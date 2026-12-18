import * as T from 'three';

// Each slice has eight storeys and eight bays. A texture array keeps adjacent
// architectural styles isolated even at the coarsest mip level. Alpha stores
// the independently painted window lighting mask rather than transparency.
let atlas;
function facadeLayers() {
  if (atlas || typeof document==='undefined') return atlas;
  const canvas=document.createElement('canvas'), lights=document.createElement('canvas');
  const size=512, count=8;
  canvas.width=canvas.height=lights.width=lights.height=size;
  const g=canvas.getContext('2d',{willReadFrequently:true});
  const l=lights.getContext('2d',{willReadFrequently:true});
  if(!g||!l)return null;
  const pixels=new Uint8Array(size*size*4*count);
  let seed=417;
  const rnd=()=>{seed=Math.imul(seed,1664525)+1013904223>>>0;return seed/4294967296;};
  function rect(color,x,y,w,h){g.fillStyle=color;g.fillRect(x,y,w,h);}
  function pane(x,y,w,h,style,lit) {
    const glass=style>=3&&style<=5;
    const reflects=g.createLinearGradient(x,y,x+w*.39,y+h);
    const low=rnd();
    reflects.addColorStop(0,glass?(low<.5?'#90b0c0':'#7293a3'):(low<.4?'#536c76':'#77939e'));
    reflects.addColorStop(1,glass?'#425e6e':'#283539');
    rect('#272e32',x-1,y-1,w+2,h+2);
    rect(reflects,x,y,w,h);
    if(lit) {
      l.fillStyle='rgb(255,255,255)';
      l.fillRect(x,y,w,h);
      l.fillStyle='rgba(0,0,0,.68)';
      l.fillRect(x,y+h*.8,w,h*.22);
    }
    if(!glass && rnd()<.61) {
      const b=3+Math.floor(rnd()*w*.45);
      rect(['#bcaf9d','#d8d2c0','#bdbfb6','#9caeb1'][Math.floor(rnd()*4)],x+1,y,b,h);
      for(let i=1;i<b;i+=4)rect('#34353144',x+i,y,2,h);
    } else if(rnd()<.35) {
      const bottom=Math.floor(h*(.19+rnd()*.49));
      rect('#c9c7b199',x,y,w,bottom);
      for(let i=1;i<bottom;i+=4)rect('#32393350',x,y+i,w,1);
    }
    if(!glass) {
      rect('#5b594f',x-2,y-2,w+4,3);
      rect('#1c242a88',x,y,w,4);
      rect('#c1c6c3',x+(w>>1),y,2,h);
      rect('#bec2bd',x,y+Math.floor(h*.25),w,1.5);
      l.clearRect(x+(w>>1),y,2,h);
      rect('#dbd6c9',x-2,y+h,w+4,2);
      rect('#42372b66',x-2,y+h+2,w+4,2);
    }
  }
  const palette=['#b07156','#dfceaf','#c5c4b7','#425968','#829ca5','#394f5b','#e1d7ba','#4a5150'];
  for (let style=0; style<count; style++) {
    rect(palette[style],0,0,size,size);
    l.clearRect(0,0,size,size);
    if(style===0) {
      for(let y=0;y<size;y+=4)for(let x=0;x<=size;x+=12) {
        rect(rnd()<.5?'#7e413766':'#eaaa8344',x-(y%8?6:0),y,11,3);
      }
    }
    for(let y=0;y<size;y+=64) {
      const wholeFloor=rnd()<.16;
      for(let x=0;x<size;x+=64) {
        const lit=rnd() < ((style<3||style===6)?.46:wholeFloor?.74:.17);
        if(style<3) {
          const stain=g.createLinearGradient(x,y,x,y+64);
          stain.addColorStop(0,'#39271a33');stain.addColorStop(.65,'#41251a00');stain.addColorStop(1,'#ffffff0d');
          rect(stain,x,y,64,64);
          const tall=style===1 && x%128===0;
          pane(x+10,y+12,tall?43:34,tall?40:33,style,lit);
          if(!tall && rnd()<.67) {
            rect('#4b4e4a77',x+46,y+42,17,13);
            rect('#cabfb3',x+47,y+40,16,11);
            for(let j=0;j<5;j++)rect('#535856',x+49+j*2,y+41,1,8);
          }
          if(tall) {
            rect('#f5e7d6',x+1,y+38,62,2);
            for(let k=0;k<8;k++)rect('#6e645d',x+4+k*8,y+40,1,14);
            rect('#ceb499',x,y+54,64,5);
            rect('#593b3066',x,y+59,64,4);
          }
          if(style===2)rect('#ebeadb',x+2,y,3,64);
        } else if(style<6) {
          const h=[52,44,55][style-3];
          for(let half=0;half<2;half++) pane(x+2+half*31,y+3,29,h,style,lit);
          rect('#34414b',x,y,64,2);
          if(style===4) {
            rect('#cdd0ce',x,y+53,64,9);
            rect('#4f6067',x,y+59,64,4);
          } else {
            rect(style===3?'#bac2bf':'#7d938c',x+1,y,style===3?4:1,64);
            rect('#28333e',x+30,y,2,64);
            rect('#d1cec3',x+32,y,.9,64);
          }
        } else if(style===6) {
          rect('#6f807e',x+2,y+5,60,53);
          pane(x+8,y+7,46,45,style,lit);
          rect('#f0efe5',x+2,y+54,60,5);
          rect('#504b4766',x+2,y+59,60,4);
          rect('#e6dcc0',x,y,4,64);
        } else {
          pane(x+3,y+17,58,42,style,true);
          rect('#e4d9c9',x,y,64,2);
          rect(['#9b4031','#195351','#513b33','#384454'][((x>>7)+y/64)%4],x,y+2,64,13);
          for(let k=0;k<5;k++) {
            rect('#f4f3def5',x+10+k*9,y+6,6,5);
            l.fillRect(x+10+k*9,y+6,6,5);
          }
          rect('#2b2927',x,y+14,64,3);
          rect('#c5a986',x,y+47,64,2);
          rect('#333e3c',x,y,3,64);
        }
      }
    }
    const rgba=g.getImageData(0,0,size,size).data;
    const open=l.getImageData(0,0,size,size).data;
    for(let i=3;i<rgba.length;i+=4)rgba[i]=open[i-3];
    pixels.set(rgba,style*size*size*4);
  }
  atlas=new T.DataArrayTexture(pixels,size,size,count);
  atlas.colorSpace=T.SRGBColorSpace;
  atlas.wrapS=atlas.wrapT=T.RepeatWrapping;
  atlas.minFilter=T.LinearMipMapLinearFilter;
  atlas.magFilter=T.LinearFilter;
  atlas.generateMipmaps=true;
  atlas.anisotropy=4;
  atlas.needsUpdate=true;
  return atlas;
}

export function skylineMaterial(night) {
  const mat=new T.MeshStandardMaterial({roughness:.54,metalness:.09});
  const layers=facadeLayers();
  if(!layers)return mat;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.dusk=night;
    shader.uniforms.skinMap={value:layers};
    shader.vertexShader='attribute vec4 pattern; varying vec3 outsideUV; varying vec3 cityP; varying float crown;\n'+shader.vertexShader
      .replace('#include <project_vertex>',`
        #include <project_vertex>
        // Compute bays from the width of this particular face. Ends of
        // long blocks have fewer bays than the long frontage.
        float across=abs(normal.x)>.5 ? length(instanceMatrix[2].xyz) : length(instanceMatrix[0].xyz);
        if (pattern.y<0.) across=length(instanceMatrix[0].xyz)*3.14159;
        float bays=max(1.,floor(across/abs(pattern.y)+.5));
        vec2 offset=floor(abs(instanceMatrix[3].xz));
        outsideUV=vec3((vec2(uv.x,1.-uv.y)*vec2(bays,pattern.z)+offset)/8.,pattern.x);
        cityP=(instanceMatrix*vec4(transformed,1.)).xyz;
        crown=pattern.w;
        if(abs(normal.y)>.5) outsideUV.z=-1.;
      `);
    shader.fragmentShader='uniform float dusk; uniform highp sampler2DArray skinMap; varying vec3 outsideUV; varying vec3 cityP; varying float crown;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        float style=outsideUV.z;
        vec4 skin=texture(skinMap,outsideUV);
        vec3 skyN=inverseTransformDirection(normalize(vNormal),viewMatrix);
        float glass=step(2.5,style)*(1.-step(5.5,style));
        float rise=smoothstep(0.,1.,cityP.y/max(2.,crown));
        float tint=.88+.12*sin(cityP.x*.25-cityP.z*.26);
        vec3 reflection=mix(vec3(.33,.47,.50),vec3(.68,.83,.89),rise);
        vec3 incident=inverseTransformDirection(normalize(-vViewPosition),viewMatrix);
        float glare=pow(max(0.,dot(reflect(incident,skyN),normalize(vec3(-.64,.32,.46)))),16.);
        diffuseColor.rgb*=(style<0.?vec3(.24,.24,.223):skin.rgb)*mix(.71,1.14,rise);
        diffuseColor.rgb*=mix(.52,1.,smoothstep(.03,2.1,cityP.y));
        totalEmissiveRadiance+=glass*reflection*(.026+.13*rise)*tint*(1.-.8*dusk)
          +vec3(.47,.28,.12)*glass*glare;
        vec3 office=mix(vec3(.46,.73,.91),vec3(1.,.59,.218),step(0.,sin(floor(cityP.x*.075)+floor(cityP.z*.08))));
        vec3 glow=mix(vec3(1.,.53,.19),office,glass);
        totalEmissiveRadiance+=glow*dusk*skin.a*step(.0,style)*mix(.72,1.1,rise)
          *mix(1.,.36,step(6.5,style));
      `)
      .replace('#include <fog_fragment>',`
        #ifdef FOG_EXP2
          // Keep the shoulder of distant forms visible below the horizon.
          // A common floor and crown profile removes the cut-out look.
          float thickness=fogDensity*vFogDepth*(.77+.11*rise);
          float mist=1.-exp(-thickness*thickness);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,mist);
        #else
          #include <fog_fragment>
        #endif
      `);
  };
  return mat;
}
