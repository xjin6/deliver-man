// Street encounters use the delivery clock. Only dispatch can pick up or deliver an order.
const roles = new Set(['courier', 'guard', 'clerk']);
const balance = 3;
const clashTimeout = 16;
const ok = { ok: true };
const refuse = reason => ({ ok: false, reason });
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const nearMissStories = {
  courier: {
    title: 'A close call', line: 'Easy! Our handlebars nearly touched. You should hear the soup sloshing around in my box.',
    talk: 'Apologize and check the box', settled: 'You check the soup together. The lid held up. The other courier clicks the box shut and waves you through.',
  },
  guard: {
    title: 'Brakes at the gate', line: 'Watch it! Your front wheel almost clipped me. Someone could step through this gate at any moment.',
    talk: 'Apologize and slow down', settled: 'You stop and check on the guard. He points out a clear way past the gate.',
  },
  clerk: {
    title: 'Too close to the counter', line: 'Whoa! I nearly dropped this tray. Give the pickup window a little room!',
    talk: 'Apologize and check the tray', settled: 'Nothing spilled. The clerk points to a spot where you can park clear of the counter.',
  },
};

function matchingOrder(actor, order) {
  if (!order?.id) return null;
  if (actor.role === 'guard') {
    return order.status === 'delivering' && order.customerId === actor.locationId ? order : null;
  }
  if (actor.role === 'clerk') {
    return ['toRestaurant', 'waiting', 'ready'].includes(order.status) && order.restaurantId === actor.locationId ? order : null;
  }
  return null;
}

// Each vignette gives the player a concrete way to settle this particular dispute.
function story(actor, order, visit, ridingOrder) {
  if (actor.role === 'clerk' && order) {
    if (actor.locationId === 'r2') {
      return {
        title: 'The receipt on the cup', line: 'Someone mixed up two cup sleeves. Can you read me the drink on your order?',
        talk: 'Check: ' + (order.items?.[0]?.name || 'drink receipt'),
        settled: 'You match the cups to their receipts. The clerk seals the bag with your pickup code.',
      };
    }
    if (actor.locationId === 'r3') {
      return {
        title: 'The bakery shelf', line: 'These just came out of the oven. The last rider grabbed the wrong bag. Can I have your code first?',
        talk: 'Read out code ' + order.pickupCode,
        settled: 'The clerk writes your code on the bag and moves the other order to a separate shelf.',
      };
    }
    if (order.status === 'ready') {
      return {
        title: 'Two identical orders', line: 'Hang on. Both bags look the same, and we had a mix-up yesterday. Let me see your number.',
        talk: 'Show code ' + order.pickupCode,
        settled: 'The clerk checks the receipt and circles your bag. Pick it up when you are ready.',
      };
    }
    return {
      title: 'Voices at the pickup window', line: 'One at a time, please! I can barely hear the kitchen. What are you here for?',
      talk: 'Ask for ' + (order.items?.[0]?.name || 'the meal on the order'),
      settled: 'You name the dish. The clerk clips your receipt to one side and takes a good look at your helmet.',
    };
  }
  if (actor.role === 'guard' && order) {
    if (actor.locationId === 'c3') {
      return {
        title: 'Which reception desk?', line: 'There are two reception desks here. We have one bag nobody claimed today. Which desk is yours for?',
        talk: 'Check: ' + (order.address || 'reception address'),
        settled: 'You show the building and name on the order. The guard points you to the right desk.',
      };
    }
    return {
      title: 'A name at the gate', line: 'Hold on. A few meals ended up at the wrong building today. Who is this one for?',
      talk: 'Confirm recipient: ' + (order.customerName || 'check the order'),
      settled: 'The guard recognizes the name and steps aside. You can hand over the meal now.',
    };
  }
  if (actor.role === 'courier' && ridingOrder?.status === 'delivering') {
    return {
      title: 'A lane for one', line: 'The soup is about to spill! This lane barely fits one scooter. Is your order running late too?',
      talk: 'Decide who goes first', settled: 'You agree to take turns. The other courier checks your latch and leaves room to pull out.',
    };
  }
  const street = {
    courier: [
      {
        title: 'Share the parking spot', line: 'I just cleared this spot and now your scooter is in it. Where are we both supposed to park?',
        talk: 'Offer to share the spot', settled: 'You stagger the scooters and open up a path to the counter. The other rider gives you a nod.',
      },
      {
        title: 'A seal on the pavement', line: 'I just sealed that bag. How did the sticker wind up down here? Did someone bump my bike?',
        talk: 'Check the box together', settled: 'The sticker caught on the lid latch. The courier replaces it and taps your seat in thanks.',
      },
    ],
    guard: [
      {
        title: 'The yellow line', line: 'Residents use this path. If you park on the line, they have to walk around you.',
        talk: 'Agree to meet outside the line', settled: 'You agree to keep the walkway clear. The guard shows you a space beside the gate.',
      },
      {
        title: 'The missing delivery shelf', line: 'We moved the shelf under the awning. Riders keep taking food to the old gate.',
        talk: 'Ask where the shelf went', settled: 'The guard explains why the shelf moved and offers to meet you at the gate next time.',
      },
    ],
    clerk: [
      {
        title: 'Keep the window clear', line: 'Can you leave a gap for the riders who have their numbers? Are you waiting for an order?',
        talk: 'Ask where to wait', settled: 'The clerk shows you where to wait and where to collect. Next time, your helmet will look familiar.',
      },
      {
        title: 'One bag short', line: 'A batch of riders just left and I am short one insulated bag. Did you happen to see it?',
        talk: 'Check beside the counter', settled: 'The bag is hanging from the side of the counter. The clerk retrieves it and clears you a spot by the window.',
      },
    ],
  };
  return street[actor.role][visit % street[actor.role].length];
}

const cues = {
  pressure: 'They press forward', opening: 'They ease off',
};
const clashChoices = [
  { id: 'push', label: 'Push back' }, { id: 'brace', label: 'Hold your ground' }, { id: 'leave', label: 'Step away' },
];
const clashPatterns = {
  courier: ['pressure', 'opening', 'opening', 'pressure', 'opening'],
  guard: ['pressure', 'pressure', 'opening', 'pressure', 'opening'],
  clerk: ['opening', 'pressure', 'opening', 'opening', 'pressure'],
};

function relationship(score) {
  if (score >= 2) return 'Trusted';
  if (score === 1) return 'On good terms';
  if (score === -1) return 'Uneasy';
  if (score <= -2) return 'Wary';
  return 'Acquaintance';
}

export function createEncounters() {
  const state = { now: 0, active: null, reputation: 0, history: [] };
  const contacts = new Map();
  const orderPasses = new Map();
  const timeAt = now => Number.isFinite(now) ? Math.max(now, state.now) : state.now;
  const relation = actorId => contacts.get(actorId)?.score || 0;
  let incident;

  function reset(now = 0) {
    contacts.clear();
    orderPasses.clear();
    incident = null;
    state.active = null;
    state.reputation = 0;
    state.history.length = 0;
    state.now = Math.max(0, Number.isFinite(now) ? now : 0);
  }

  function available(actor, now, { order, automatic = false, incident: trigger } = {}) {
    if (state.active || !actor?.id || !roles.has(actor.role)) return false;
    const contact = contacts.get(actor.id);
    if (contact && timeAt(now) < contact.readyAt) return false;
    if (trigger === 'nearMiss') return true;
    const target = matchingOrder(actor, order);
    if (target && orderPasses.get(actor.id)?.has(target.id)) return false;
    // Familiar staff wave the player through on deliveries. Voluntary conversations remain available.
    if (automatic && (!target || (contact?.score ?? 0) >= 2)) return false;
    return true;
  }

  function start(actor, now, context = {}) {
    if (!available(actor, now, context)) return refuse('They have nothing more to say just now.');
    state.now = timeAt(now);
    const contact = contacts.get(actor.id) || { score: 0, visits: 0, readyAt: 0 };
    const nearMiss = context.incident === 'nearMiss';
    const order = nearMiss ? null : matchingOrder(actor, context.order);
    const scene = nearMiss ? nearMissStories[actor.role] : story(actor, order, contact.visits, context.order);
    let greeting = '';
    if (contact.score < 0) greeting = 'I remember what happened last time. ';
    else if (contact.score > 0) greeting = 'Good to see you again. ';
    else if (!contact.visits && state.reputation <= -2) greeting = 'Everyone has heard about that scuffle. ';
    incident = { scene, visit: contact.visits, requiresCheck: Boolean(order && contact.score < 0), expiresAt: 0 };
    state.active = {
      actorId: actor.id, role: actor.role, name: actor.name, placeName: actor.placeName || '',
      orderId: order?.id || null, relation: contact.score, relationship: relationship(contact.score),
      title: scene.title, line: greeting + scene.line, phase: 'dialogue',
      choices: [{ id: 'talk', label: scene.talk }, { id: 'clash', label: 'Start a scuffle' }, { id: 'leave', label: 'Walk away' }],
      round: 0, playerBalance: balance, npcBalance: balance, cue: '', lastAction: '',
    };
    return ok;
  }

  function finish(kind, title, text, change) {
    const a = state.active;
    const score = clamp(a.relation + change, -3, 3);
    const before = state.reputation;
    state.reputation = clamp(before + score - a.relation, -12, 12);
    const delay = kind === 'leave' ? 30 : kind === 'peace' ? 65 : 100;
    contacts.set(a.actorId, { score, visits: incident.visit + 1, readyAt: state.now + delay });
    if (a.orderId) {
      const passed = orderPasses.get(a.actorId) || new Set();
      passed.add(a.orderId);
      orderPasses.set(a.actorId, passed);
    }
    const outcome = {
      actorId: a.actorId, role: a.role, name: a.name, title, text, kind, time: state.now,
      orderId: a.orderId, reputationDelta: state.reputation - before,
      relation: score, relationship: relationship(score), lastAction: a.lastAction,
    };
    state.history.unshift(outcome);
    if (state.history.length > 30) state.history.pop();
    state.active = null;
    incident = null;
    return { ok: true, outcome };
  }

  function nextCue() {
    const a = state.active;
    const pattern = clashPatterns[a.role];
    return pattern[(incident.visit + a.round - 1) % pattern.length];
  }

  function tick(now) {
    state.now = timeAt(now);
    if (state.active?.phase === 'clash' && state.now >= incident.expiresAt) {
      return finish('clash', 'The crowd steps in', 'A passerby steps between you. The other person backs off, but word of this will travel.', -1);
    }
    return ok;
  }

  function choose(action, now) {
    const expired = tick(now);
    if (expired.outcome) return expired;
    const a = state.active;
    if (!a || !a.choices.some(choice => choice.id === action)) return refuse('You cannot do that right now.');
    if (action === 'leave') {
      if (a.phase === 'clash') return finish('clash', 'You step back', 'You put some distance between you. They let you go, but they will remember this.', -1);
      return finish('leave', 'Going your separate ways', 'You make room and carry on with your shift.', 0);
    }
    if (action === 'talk' && incident.requiresCheck) {
      incident.requiresCheck = false;
      state.active = {
        ...a, line: 'Last time did not go so well. Show me the original order once more, then we are good.',
        choices: [{ id: 'confirm', label: 'Show the original order' }, ...a.choices.slice(1)],
      };
      return ok;
    }
    if (action === 'talk' || action === 'confirm') return finish('peace', 'All cleared up', incident.scene.settled, 1);
    if (action === 'clash') {
      state.active = { ...a, phase: 'clash', round: 1, choices: clashChoices, line: 'You bump shoulders. Watch for a shift in their stance and keep your balance.' };
    } else {
      // A shove during an opening or holding steady under pressure wins the exchange.
      const correct = action === (nextCue() === 'pressure' ? 'brace' : 'push');
      state.active = {
        ...a, lastAction: action, round: a.round + 1,
        playerBalance: a.playerBalance - (correct ? 0 : 1), npcBalance: a.npcBalance - (correct ? 1 : 0),
        line: correct ? 'They give up a step. People nearby turn to watch.' : 'You lose a step. A bicycle bell rings behind you.',
      };
      if (state.active.playerBalance === 0) return finish('clash', 'Forced back', 'You stumble back. A passerby steadies the scooter; the other person turns away.', -2);
      if (state.active.npcBalance === 0) return finish('clash', 'They back away', 'They let go. A few neighbors saw the whole thing, and word is getting around.', -2);
    }
    incident.expiresAt = state.now + clashTimeout;
    state.active.cue = cues[nextCue()];
    return ok;
  }

  // Real-time street incidents share the same shift reputation and contacts
  // as dialogue choices, but cannot sign off an order or close a conversation.
  function recordIncident({id,name,kind,time}) {
    if(state.active || !id)return null;
    const previous=state.reputation;
    state.now=timeAt(time);
    const assault=kind==='fight';
    const contact=contacts.get(id)??{score:0,visits:0,readyAt:0};
    const score=clamp(contact.score-(assault?1:2),-3,3);
    contacts.set(id,{score,visits:contact.visits+1,readyAt:Math.max(contact.readyAt,state.now+10)});
    state.reputation=clamp(previous-(assault?1:2),-12,12);
    const outcome={kind,time:state.now,actorId:id,name:name||'Neighborhood',orderId:null,
      title:assault?'Street fight':'Vehicle taken',
      text:assault?'Word of the fight has reached the neighborhood.':'Neighbors saw you take the vehicle.',
      reputationDelta:state.reputation-previous,relation:score,relationship:relationship(score)};
    state.history.unshift(outcome);
    if(state.history.length>30)state.history.pop();
    return outcome;
  }
  return { state, reset, available, start, choose, tick, relation,recordIncident };
}
