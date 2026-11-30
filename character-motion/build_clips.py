"""Rebuild Qinghe's two locomotion cycles from original CMU optical marker files.

python -m pip install c3d==0.6.0 numpy
python character-motion/build_clips.py --cache /tmp/qinghe-c3d
The raw captures are only used by this authoring step. Runtime is fully offline.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import struct
import urllib.request

import c3d
import numpy as np

TAKES = {
    # Absolute C3D frame numbers, from one right heel arrival to the next.
    "walk": ("16_15", 638, 780, "66cdd37dac422c0b39437db33f4f44fccada49c69760ce486eefd66fb4831ff2"),
    "run": ("16_35", 405, 501, "46215b4bafc12c9d37911e4a56099dbd667696fdbf1d191bec0d10adc0f8b0bf"),
}
SAMPLES = 48


def unit(vectors):
    return vectors / np.maximum(0.00001, np.linalg.norm(vectors, axis=1, keepdims=True))


def body_angles(right, up):
    right, up = unit(right), unit(up)
    return np.column_stack((np.arctan2(up[:, 2], up[:, 1]),
                            np.arctan2(-right[:, 2], right[:, 0]),
                            np.arcsin(np.clip(right[:, 1], -1, 1))))


def build(cache, take, first, last, checksum):
    path = cache / (take + ".c3d")
    if not path.exists():
        url = f"https://mocap.cs.cmu.edu/subjects/16/{take}.c3d"
        urllib.request.urlretrieve(url, path)
    raw = bytearray(path.read_bytes())
    assert hashlib.sha256(raw).hexdigest() == checksum, "CMU source differs from verified take"
    # The original Vicon exports report 1 analog subframe in their header, 5 in
    # parameters and zero actual analog channels. Align that unused header word
    # for py-c3d's consistency check; point frames and all marker bytes are untouched.
    assert struct.unpack_from("<H", raw, 4)[0] == 0
    struct.pack_into("<H", raw, 18, 5)
    reader = c3d.Reader(io.BytesIO(raw))
    assert reader.point_rate == 120 and reader.analog_used == 0
    labels = [label.strip().split(":")[-1] for label in reader.point_labels]
    samples = np.stack([points for frame, points, _ in reader.read_frames() if first <= frame <= last])
    assert samples.shape[0] == last - first + 1

    def marker(name):
        i = labels.index(name)
        assert np.all(samples[:, i, 3] >= 0), "untracked marker " + name
        return samples[:, i, :3].astype(float) * 0.001  # both source files use millimetres

    pelvis = (marker("LHJ0") + marker("RHJ0")) * 0.5
    travel = pelvis[-1, :2] - pelvis[0, :2]
    stride = np.linalg.norm(travel)
    forward = travel / stride
    right = np.array([forward[1], -forward[0]])
    duration = (last - first) / reader.point_rate
    t = np.linspace(0, 1, len(pelvis))
    reference = pelvis[0, :2] + t[:, None] * travel

    def axes(vector):
        return np.column_stack((vector[:, :2] @ right, vector[:, 2], -vector[:, :2] @ forward))

    def position(vector):
        local = vector.copy()
        local[:, :2] -= reference
        return axes(local)

    def joint(name):
        return position(marker(name))

    hip = position(pelvis)
    shoulders = (joint("LSHO") + joint("RSHO")) * 0.5
    head = (joint("LFHD") + joint("RFHD") + joint("LBHD") + joint("RBHD")) * 0.25
    pelvis_right = joint("RHJ0") - joint("LHJ0")
    pelvis_up = joint("LBK0") - hip
    shoulder_right = joint("RSHO") - joint("LSHO")
    head_right = (joint("RFHD") + joint("RBHD") - joint("LFHD") - joint("LBHD")) * 0.5
    tracks = {
        "hip": hip,
        "pelvisRotation": body_angles(pelvis_right, pelvis_up),
        "chestRotation": body_angles(shoulder_right, shoulders - hip),
        "headRotation": body_angles(head_right, head - shoulders),
    }
    tracks["pelvisRotation"][:, 0] *= 0.38
    tracks["headRotation"][:, 0] *= 0.48
    for channel in ["pelvisRotation", "chestRotation", "headRotation"]:
        tracks[channel][:, 1:] -= np.mean(tracks[channel][:, 1:], axis=0)
    leg = np.linalg.norm(joint("LFE0") - joint("LHJ0"), axis=1) + np.linalg.norm(joint("LTI0") - joint("LFE0"), axis=1)
    for side in ("L", "R"):
        def part(name):
            return joint(side + name)

        heel, toe = part("HEE"), part("TOE")
        ankle = part("TI0")
        pitch = np.arctan2(toe[:, 1] - heel[:, 1], heel[:, 2] - toe[:, 2]) + .06
        # Lateral markers sit on the outside of the elbow. Bring the optical
        # marker roughly to the centre of the joint before deriving directions.
        elbow = part("ELB").copy()
        elbow[:, 0] += .026 if side == "L" else -.026
        wrist = (part("WRA") + part("WRB")) * .5
        heel_speed = np.linalg.norm(np.gradient(marker(side+"HEE")[:, :2], axis=0), axis=1) * reader.point_rate
        toe_speed = np.linalg.norm(np.gradient(marker(side+"TOE")[:, :2], axis=0), axis=1) * reader.point_rate
        plant = np.clip((.85 - (heel_speed + toe_speed)*.5) / .55, 0, 1)
        plant *= np.clip((.12 - np.maximum(heel[:, 1], toe[:, 1]))/.055, 0, 1)
        tracks[side] = np.column_stack((ankle, unit(part("FE0")-part("HJ0")), pitch, plant,
                                        unit(elbow - part("SHO")), unit(wrist - elbow),
                                        unit(part("FIN") - wrist), unit(part("WRA") - part("WRB"))))

    # Correct the small measured difference between the two matching contacts
    # over the whole cycle to produce a continuous repeating clip. Keep the
    # raw asymmetry between the left and right steps.
    matrices = []
    seam_start = .5 + .5 * np.cos(np.pi * np.minimum(1, t / .14))
    for track in tracks.values():
        track = track + .5 * (track[-1] - track[0]) * (seam_start - seam_start[::-1])[:, None]
        sampled = np.column_stack([np.interp(np.arange(SAMPLES)/SAMPLES, t, channel) for channel in track.T])
        matrices.append(sampled)
    values = np.column_stack(matrices)
    return {"take": take, "frames": [first,last], "samples": SAMPLES, "channels": values.shape[1],
            "duration": round(duration,5), "stride": round(float(stride),5),
            "leg": round(float(np.median(leg)),5), "values": np.rint(values * 1000).astype(int).reshape(-1).tolist()}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True)
    options = parser.parse_args()
    options.cache.mkdir(parents=True, exist_ok=True)
    tracks = {name: build(options.cache, *take) for name, take in TAKES.items()}
    Path(__file__).with_name("clips.json").write_text(json.dumps(tracks, separators=(",",":"))+"\n", encoding="utf-8")
