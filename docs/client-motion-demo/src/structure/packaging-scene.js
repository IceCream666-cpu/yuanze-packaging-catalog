import {PACKAGING_PRODUCTS} from './packaging-products.js';
import * as T from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';

const clamp = T.MathUtils.clamp;
const smooth = (a, b, x) => { const t = clamp((x-a)/(b-a), 0, 1); return t*t*(3-2*t); };

function disposeObjects(...objects) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  objects.forEach(object => object?.traverse(o => {
    if (o.geometry) geometries.add(o.geometry);
    if (o.customDepthMaterial) materials.add(o.customDepthMaterial);
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => materials.add(m));
  }));
  materials.forEach(m => {Object.values(m).forEach(v => {if (v?.isTexture) textures.add(v);}); m.dispose();});
  geometries.forEach(g => g.dispose()); textures.forEach(t => t.dispose());
}

export async function mountPackagingScene(host, { onError, onReady, modelRequest, signal, product = PACKAGING_PRODUCTS['poster-012'], design = {background:'#f4c8d6',name:'Beach Magic'} } = {}) {
  const pdrn = product.file === 'poster-039.glb';
  const moisture = product.file === 'poster-049.glb';
  const moistureV2 = product.file === 'poster-049-v2.glb';
  const dailyEmulsionV2 = product.file === 'poster-072-v2.glb';
  const beachMagicV2 = product.file === 'poster-012-v2.glb';
  const goldenV2 = product.file === 'poster-056-v2.glb';
  const softBodyV3 = product.file === 'poster-084-v3.glb';
  const handGelV2 = product.file === 'poster-081-v2.glb';
  const glassLabelShadow = moistureV2 || dailyEmulsionV2 || beachMagicV2 || goldenV2 || softBodyV3 || handGelV2;
  const woodland = product.file === 'poster-042.glb';
  const pureVolume = product.file === 'poster-051.glb';
  const gentle = product.file === 'poster-044.glb';
  const coastal = product.file === 'poster-047.glb';
  const golden = product.file === 'poster-056.glb';
  const b5 = product.file === 'poster-057.glb';
  const bodyOil = product.file === 'poster-073.glb';
  const handGel = product.file === 'poster-081-v1.glb' || handGelV2;
  const softBodyGlass = product.file === 'poster-084-v2.glb' || softBodyV3;
  const amberGinger = product.file === 'poster-067-v2.glb';
  const essenceWater = ['poster-068-v2.glb','poster-068-v3.glb'].includes(product.file);
  const review = product.review, appearance = review?.appearance, explosion = review?.explosion;
  let disposed = false, frame = 0, lastTime = 0;
  let renderer, canvas, scene, envTarget, oilEnvTarget, key, observer, api, studio;
  let down, move, up, lost, visible;
  let modelScenes = [];
  const mark = phase => modelRequest?.mark(phase);
  const signals = [signal, modelRequest?.signal].filter(Boolean);
  const abortReason = () => signals.find(value => value.aborted)?.reason || new DOMException('Packaging view closed', 'AbortError');
  let rejectAbort;
  const aborted = new Promise((resolve, reject) => {rejectAbort = reject;});
  aborted.catch(() => {});
  const cancelled = () => {dispose(); rejectAbort(abortReason());};
  function dispose() {
    if (disposed) return;
    disposed = true; cancelAnimationFrame(frame); observer?.disconnect();
    signals.forEach(value => value.removeEventListener('abort', cancelled));
    canvas?.removeEventListener('pointerdown', down); canvas?.removeEventListener('pointermove', move);
    canvas?.removeEventListener('pointerup', up); canvas?.removeEventListener('pointercancel', up);
    canvas?.removeEventListener('lostpointercapture', up); canvas?.removeEventListener('webglcontextlost', lost);
    document.removeEventListener('visibilitychange', visible);
    disposeObjects(scene, studio, ...modelScenes);
    envTarget?.dispose(); oilEnvTarget?.dispose(); key?.shadow.map?.dispose(); key?.shadow.mapPass?.dispose();
    renderer?.dispose(); canvas?.remove();
    if (host.__packagingScene === api) delete host.__packagingScene;
  }
  signals.forEach(value => value.addEventListener('abort', cancelled, {once: true}));
  try {
  if (signals.some(value => value.aborted)) throw abortReason();
  if (!modelRequest) throw new Error('A packaging model request is required.');
  // The authenticated request already started in the lightweight detail loader.
  // Prepare the unchanged studio while its bytes travel over the network.
  renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, product.file === 'poster-066.glb' ? 2 : 1.75));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.setClearColor(design.background, 1);
  host.append(renderer.domElement);
  canvas = renderer.domElement;
  canvas.setAttribute('aria-label', `${design.name} 分层包材模型，可拖拽旋转`);
  canvas.setAttribute('role', 'img');
  canvas.style.touchAction = 'pan-y';
  scene = new T.Scene();
  scene.background = new T.Color(design.background);
  const camera = new T.OrthographicCamera(-3, 3, 3, -3, .01, 100);
  const root = new T.Group();
  scene.add(root);
  // Neutral studio reflections keep the clear wall legible even at grazing angles.
  // Reflection cards live only in the environment map and never obstruct the product.
  studio = new T.Scene();
  studio.background = new T.Color('#858480');
  const cardGeometry = new T.PlaneGeometry(1, 1);
  const cardMaterials = [];
  const reflectionCard = (position, scale, color, strength, target = studio) => {
    const material = new T.MeshBasicMaterial({ color, side: T.DoubleSide });
    material.color.multiplyScalar(strength); cardMaterials.push(material);
    const card = new T.Mesh(cardGeometry, material);
    card.position.set(...position); card.scale.set(...scale, 1); card.lookAt(0, 0, 0);
    target.add(card);
  };
  reflectionCard([-5, 3, 4], [2.3, 7], '#fff8eb', 3.2);
  reflectionCard([5, 1, 1], [1.4, 6], '#edf4ff', 2.1);
  reflectionCard([0, 7, -1], [5, 3], '#ffffff', 1.7);
  reflectionCard([-3, 0, -5], [2.3, 5], '#faf4e9', 1.1);
  reflectionCard([0, 0, 7], [2.8, 7], '#4f5052', 1);
  if (pdrn || moisture || appearance?.metal) {
    studio.background.set('#b9b9b5');
    reflectionCard([0, 8, 0], [14, 14], '#ffffff', 2.2);
    reflectionCard([0, 2, -7], [12, 5], '#ffffff', 2.5);
    reflectionCard([-4, 2, 5], [3, 10], '#ffffff', 3.6);
    reflectionCard([4, 2, 5], [2, 10], '#ffffff', 3.1);
    reflectionCard([-1.7, 2, 6], [.6, 9], '#111311', .25);
    reflectionCard([1.8, 2, 6], [.4, 9], '#121412', .25);
    reflectionCard([-7, 1, 0], [4, 10], '#121512', 1);
    reflectionCard([7, 1, 0], [4, 10], '#121512', 1);
  }
  if (woodland || coastal || golden || b5 || review) {
    reflectionCard([-4, 2, 5], [1.5, 8], '#ffffff', 2.6);
    reflectionCard([4, 2, 5], [.7, 7], '#ffffff', 1.9);
  }
  if (golden) {
    reflectionCard([1.8, 2, 7], [.25, 6], '#ffffff', 3.5);
    reflectionCard([-1.8, 2, 7], [.15, 6], '#ffffff', 2.8);
  }
  const pmrem = new T.PMREMGenerator(renderer);
  mark('pmremStart');
  try {
    envTarget = pmrem.fromScene(studio, .025);
    if (bodyOil) {
      // A dedicated glass studio keeps the ivory cap on its approved lighting.
      const glassStudio = new T.Scene(); glassStudio.background = new T.Color('#343638');
      reflectionCard([-4, 2, 5], [.55, 8], '#ffffff', 4.2, glassStudio);
      reflectionCard([4, 1, 3], [.28, 7], '#eef4ff', 3.2, glassStudio);
      reflectionCard([0, 6, -2], [4, 2], '#ffffff', 2, glassStudio);
      reflectionCard([-4, 1, -4], [2, 6], '#ffffff', 1.4, glassStudio);
      oilEnvTarget = pmrem.fromScene(glassStudio, .012);
    }
  } finally {pmrem.dispose();}
  mark('pmremEnd');
  scene.environment = envTarget.texture;
  cardGeometry.dispose(); cardMaterials.forEach(m => m.dispose()); studio = null;
  scene.add(new T.HemisphereLight(0xf5f2ed, 0x716961, .32));
  key = new T.DirectionalLight(0xfff6e9, 2.3); key.position.set(-4, 6, 4);
  key.target.position.set(0, 2.5, 0); scene.add(key, key.target);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 5, bottom: -4, near: .1, far: 18 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = .004; key.shadow.bias = -.00015; key.shadow.radius = 3;
  const rim = new T.DirectionalLight(0xf2f5ff, 1.1); rim.position.set(4, 4, -3); scene.add(rim);
  const fill = new T.DirectionalLight(0xfff9ef, .16); fill.position.set(1, 1, 7); scene.add(fill);
  if (goldenV2) {
    const coverLight = new T.PointLight(0xfffaed, 18, 0, 2);
    coverLight.position.set(-1.7, 3.2, 3); scene.add(coverLight);
  }
  const bounce = new T.DirectionalLight(0xf3f0ea, 1.25); bounce.position.set(0, -3, 6); scene.add(bounce);

  const parsed = modelRequest.promise.then(bytes => {
    if (disposed) throw abortReason();
    mark('parseStart');
    return new GLTFLoader().parseAsync(bytes, '');
  }).then(gltf => {
    const scenes = product.finishes ? gltf.scenes : [gltf.scene];
    if (disposed) {disposeObjects(...scenes); throw abortReason();}
    mark('parseEnd');
    return scenes;
  });
  modelScenes = await Promise.race([parsed, aborted]);
  const collection = product.kind === 'collection';
  const pump = product.file === 'liaose-pump.glb';
  const assemblies = modelScenes.map(model => {
    model.scale.setScalar(product.scale);
    const parts = Object.fromEntries(product.parts.map(part => [part.key,
      product.finishes ? model.children.find(node => node.userData.partKey === part.node) : model.getObjectByName(part.node)]));
    if (Object.values(parts).some(v => !v)) throw new Error('All approved packaging components are required.');
    const rest = Object.fromEntries(Object.entries(parts).map(([key, value]) => [key, { p: value.position.clone(), q: value.quaternion.clone(), s: value.scale.clone() }]));
    return {model, parts, rest};
  });
  if (product.finishes?.some(finish => !assemblies.some(a => a.model.name === finish.scene))) {
    throw new Error('Missing packaging finish.');
  }
  let model, parts, rest;
  function configureMesh(o) {
    if (!o.isMesh) return;
    let component=o; while(component.parent && component.parent!==model) component=component.parent;
    const isReviewOvercap=review && component===parts.overcap;
    const isReviewFilm=review && component===parts.refill;
    const isOilGlass=bodyOil && component===parts.body && o.material.transmission>.5;
    o.frustumCulled = false;
    // GLTFLoader replaces spaces in object names; userData retains the source name.
    const isPullTongue = (o.userData.name || o.name).replaceAll('_', ' ').includes('short flexible pull tongue');
    // Component-specific finishes must not mutate another part sharing the GLB material.
    if (isOilGlass || isPullTongue || isReviewOvercap || isReviewFilm || (golden && o.material.name.includes('olive')) || (appearance?.tintedGlass && o.material.transmission>.5)) o.material = o.material.clone();
    const m = o.material;
    if (isPullTongue) m.color.multiplyScalar(.9);
    if (m.map) { m.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); }
    if (pump || collection) {
      m.envMapIntensity = .65; o.castShadow = !m.map; o.receiveShadow = !m.map;
      // WebGL shadow maps treat the nearly clear print carrier as an opaque sheet.
      if (appearance?.carrierOpacity && [parts.label, parts.logo, parts.print].includes(component)) {
        o.castShadow=false; o.receiveShadow=false;
      }
      if (pdrn || moisture || woodland || gentle || coastal || golden || b5 || review) {
        if (m.map) {m.specularIntensity=.05; if (!review || m.metalness<.3) m.roughness=.7; m.envMapIntensity=.1;}
        if (m.transmission > .5) {
          if (!review && !woodland && !(golden && m.name.includes('olive'))) m.color.set('#ffffff');
          if (!review) m.transmission=1;
          m.roughness=review ? Math.max(appearance.frosted && !(isReviewOvercap && appearance.clearOvercap === true) ? .24 : .012,m.roughness) : woodland ? .035 : golden && m.name.includes('olive') ? .035 : .012;
          m.ior=1.48; m.thickness=isReviewFilm ? .005 : isReviewOvercap || gentle && m.name.includes('cover') ? .012 : .08; m.envMapIntensity=.3;
          if(isReviewFilm) m.color.set('#ffffff');
          if ((woodland && m.name.includes('amber')) || (golden && m.name.includes('olive'))) {
            m.attenuationColor.copy(m.color); m.color.set('#ffffff');
            m.attenuationDistance=golden ? .18 : .85; m.thickness=.12; m.envMapIntensity=golden ? 1.4 : .65;
          }
          if (appearance?.tintedGlass) {m.attenuationColor.copy(m.color);m.color.set('#ffffff');m.attenuationDistance=appearance.attenuationDistance;}
          // Match the untonemapped backdrop through the clear wall.
          m.toneMapped=isReviewOvercap && appearance?.overcapToneMapped !== false && appearance?.clearOvercap !== true; m.specularIntensity=review ? .35 : .7;
          if (appearance?.referenceGlass) {m.envMapIntensity=.75; m.specularIntensity=.8; m.thickness=isReviewOvercap ? .02 : .045;}
          m.transparent=false; m.opacity=1; m.side=isReviewOvercap || isReviewFilm || golden && m.name.includes('overcap') ? T.FrontSide : T.DoubleSide;
          // Keep both hollow-wall interfaces; narrow studio reflections describe the clear glass.
          if (isOilGlass) {
            m.color.set('#ffffff'); m.transmission=1; m.roughness=.018; m.ior=1.52;
            m.thickness=.12; m.envMap=oilEnvTarget.texture; m.envMapIntensity=1; m.specularIntensity=1;
          }
          // The same restrained rim correction used by the first approved glass jar.
          m.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
              float wallEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 9.0);
              gl_FragColor.rgb *= 1.0 - ${isOilGlass || beachMagicV2 || goldenV2 ? ".08" : ".18"} * wallEdge;
            `);
          };
          o.castShadow=false; o.receiveShadow=false;
        } else if (m.metalness > .9) {
          m.roughness=review ? Math.max(.06,m.roughness) : moisture ? .16 : .075; m.envMapIntensity=1;
          o.castShadow=false;
        }
      }
      if (product.file === 'poster-066.glb') {
        if (m.name === 'Rose champagne gold pump seat') m.envMapIntensity=.65;
        if (m.name === 'Rose satin white press head') {m.envMapIntensity=.3;m.specularIntensity=.3;}
      }
      if (gentle && m.name === 'Gentle clear plastic dip tube') {
        m.transmission=.98; m.roughness=.06; m.ior=1.46; m.thickness=.0076;
        m.side=T.FrontSide; m.envMapIntensity=.65;
      }
      if (golden && m.name === 'Golden clear plastic dip tube') {
        m.transmission=.98; m.roughness=.06; m.ior=1.46; m.thickness=.0165;
        m.side=T.FrontSide; m.envMapIntensity=.65;
      }
      if (product.file === 'poster-061.glb' && m.name === 'Body Cream clear plastic dip tube' || product.file === 'poster-064.glb' && m.name === 'Aromatic clear plastic dip tube' || product.file === 'poster-065.glb' && m.name === 'Tea Tree clear plastic dip tube' || product.file === 'poster-066.glb' && m.name === 'Rose clear plastic dip tube') {
        m.transmission=1; m.roughness=.06; m.ior=1.46; m.thickness=.0225;
        if (product.file === 'poster-064.glb') m.thickness=.02918;
        if (product.file === 'poster-065.glb') m.thickness=.01868;
        if (product.file === 'poster-066.glb') m.thickness=.02949;
        m.side=T.FrontSide; m.envMapIntensity=1.2; m.specularIntensity=1; m.clearcoat=.2; m.clearcoatRoughness=.06;
        m.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
            float tubeEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);
            gl_FragColor.rgb *= 1.0 - 0.24 * tubeEdge;
          `);
        };
      }
      if (goldenV2 && component === parts.overcap) {
        m.attenuationColor.copy(m.color); m.color.set('#bec990'); m.attenuationDistance=.09;
        m.thickness=.10; m.roughness=.13; m.envMapIntensity=1.3; m.specularIntensity=.8;
      }
      if (golden && m.name === 'Golden neutral frosted thick glass') m.roughness=.28;
      if (pureVolume && m.name === 'Pure Volume clear plastic dip tube') {
        m.toneMapped=false; m.thickness=.0155;
        o.castShadow=false; o.receiveShadow=false;
        m.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
            float wallEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 9.0);
            gl_FragColor.rgb *= 1.0 - 0.18 * wallEdge;
          `);
        };
      }
      // shortcut: Blend the inner tube in WebGL's single transmission pass; use multipass rendering if accurate nested refraction is required.
      if ((b5 || appearance?.pipette) && m.transmission > .5) m.depthWrite=false;
      if ((b5 || appearance?.pipette) && m.name.toLowerCase().includes('pipette')) {m.transmission=0; m.transparent=true; m.opacity=.38; m.depthWrite=false; m.side=T.FrontSide; o.renderOrder=1;}
      if (handGel || softBodyGlass || amberGinger || essenceWater || glassLabelShadow) {
        // The woven RGB textures have no cutouts; include their rear faces in the glass transmission pass.
        if (m.name === 'Warm ivory woven label' || m.name === 'Black woven side flag') {
          m.transparent=false; m.opacity=1; m.alphaTest=0;
        }
        if (component === parts.body && (!(amberGinger || essenceWater || glassLabelShadow) || m.transmission > .5)) {
          // The mesh already contains both hollow-wall interfaces; avoid Three's extra DoubleSide back-face pass.
          m.side=T.FrontSide; m.depthWrite=false; m.thickness=(amberGinger || essenceWater) ? .12 : .045;
          // shortcut: retain a small surface response for real-time shadows; full transmitted shadows need path tracing.
          if (amberGinger || essenceWater || glassLabelShadow) m.transmission=.94;
          if (glassLabelShadow) {
            o.receiveShadow=true;
            const glassShader=m.onBeforeCompile;
            // shortcut: attenuate transmitted glass using the real label shadow map; full spectral transmission requires path tracing.
            m.onBeforeCompile=shader=>{
              glassShader(shader);
              shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
                .replace('#include <dithering_fragment>', `#include <dithering_fragment>\ngl_FragColor.rgb *= mix(${dailyEmulsionV2 || goldenV2 ? '.97' : '.88'}, 1.0, getShadowMask());`);
            };
          }
        }
        if ((goldenV2 && m.name === 'Golden clear plastic dip tube') || m.name === 'Transparent polyethylene dip tube' || ((softBodyGlass || moistureV2 || dailyEmulsionV2) && m.name === 'Clear polyethylene hollow suction tube') || (amberGinger && m.name === 'Amber clear polyethylene hollow dip tube')) {
          // shortcut: composite the nested clear tube after glass; exact nested refraction needs a multipass renderer.
          m.transmission=0; m.transparent=true; m.opacity=.55; m.depthWrite=false; m.side=T.FrontSide;
          m.color.set('#e7ece8'); m.roughness=.06; m.specularIntensity=.8; m.envMapIntensity=.65;
          o.renderOrder=1;
          m.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
              float tubeEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);
              gl_FragColor.a *= mix(.35, 1.0, tubeEdge);
            `);
          };
        }
      }
      // Physical labels cast onto the container; transparent ink carriers must not cast opaque quads.
      if (appearance?.labelShadows && component === parts.label && !appearance.carrierOpacity && !m.transparent && m.opacity >= .99 && !(m.transmission > .5)) {
        o.castShadow=true; o.receiveShadow=true;
      }
      if (appearance?.thinFilmShadows && component === parts.label) {
        // Alpha-hashed depth preserves a weak film shadow; Daily's clear film needs reduced extinction in WebGL.
        o.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:m.map,opacity:m.opacity*(dailyEmulsionV2 || goldenV2 ? .25 : 1),alphaHash:true});
        o.castShadow=true;
      }
      if (appearance?.thinFilmShadows && component === parts.body) o.receiveShadow=true;
      if (b5 && m.map) m.toneMapped=false;
      if (m.map) {m.depthWrite=!m.transparent; m.polygonOffset=true; m.polygonOffsetFactor=-1; o.renderOrder=m.transparent?2:0;}
      return;
    }
    if (o === parts.print) {m.depthWrite=false; m.polygonOffset=true; m.polygonOffsetFactor=-1; o.renderOrder=2;}
    if (m.transmission > .5) {
      m.transmission = 1; m.roughness = .035; m.thickness = .0024;
      m.ior = 1.47; m.envMapIntensity = 1.05; m.color.set('#ffffff');
      m.transparent = false; m.opacity = 1; m.depthWrite = true; m.side = T.DoubleSide;
      m.clearcoat = .12; m.clearcoatRoughness = .08;
      // Web transmission does not resolve the nested inner/outer wall bounces.
      // Keep a restrained rim correction; stronger values make the jar look smoky.
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
          float wallEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 9.0);
          gl_FragColor.rgb *= 1.0 - 0.18 * wallEdge;
        `);
      };
      o.castShadow = false; o.receiveShadow = false;
    } else {
      // Preserve the original Blender materials: slightly warmer lid interior,
      // satin shell and a cooler inner cover, instead of flattening all to white.
      m.envMapIntensity = .5;
      // Only the pull tongue occludes light on its shallow inner cover.
      o.castShadow = isPullTongue; // taste-skill-ignore: physical contact shadow.
      o.receiveShadow = !m.map;
      if (!m.map) {
        m.roughness = m.name === 'WarmWhiteInnerLid' ? .38 : .34;
      } else {
        m.roughness = .62; m.alphaTest = .35; m.depthWrite = true; m.transparent = false;
      }
    }
    m.needsUpdate = true;
  }
  for (const assembly of assemblies) {
    ({model, parts, rest} = assembly);
    model.traverse(configureMesh);
    // Keep the lettering above the translucent substrate at every viewing angle.
    if (gentle || golden || b5 || review) parts.print.traverse(o => {if (o.isMesh) o.renderOrder=3;});
    parts.logo?.traverse(o => {if (o.isMesh) o.renderOrder=3;});
  }
  function showAssembly(assembly) {
    root.remove(model);
    ({model, parts, rest} = assembly);
    root.add(model);
  }
  showAssembly(product.finishes ? assemblies.find(a => a.model.name === product.finishes[0].scene) : assemblies[0]);
  const shadowCanvas = document.createElement('canvas'); shadowCanvas.width = shadowCanvas.height = 256;
  const context = shadowCanvas.getContext('2d');
  const gradient = context.createRadialGradient(128, 128, 4, 128, 128, 124);
  gradient.addColorStop(0, 'rgba(57,49,42,.30)'); gradient.addColorStop(.45, 'rgba(57,49,42,.13)'); gradient.addColorStop(1, 'rgba(71,53,44,0)');
  context.fillStyle = gradient; context.fillRect(0, 0, 256, 256);
  const shadowTexture = new T.CanvasTexture(shadowCanvas); // taste-skill-ignore: physical grounding texture.
  const shadow = new T.Mesh(new T.PlaneGeometry(4.6, 4.6), new T.MeshBasicMaterial({map: shadowTexture, transparent: true, depthWrite: false})); // taste-skill-ignore: physical grounding under the model.
  shadow.rotation.x = -Math.PI/2; shadow.position.y = -.025; scene.add(shadow);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let target = 0, current = 0, yaw = 0, pitch = 0, desiredYaw = 0, desiredPitch = 0, selected = null, focus = 0, width = 1, height = 1;
  const capTilt = new T.Quaternion(), linerTilt = new T.Quaternion();
  const rotationEuler = new T.Euler();
  let pointer = null;
  let zoom = 1, desiredZoom = 1, panX = 0, panY = 0, grabbed = false;
  function releaseGrab() {
    grabbed = false; desiredZoom = 1; panX = 0; panY = 0;
    invalidate();
  }
  function pose() {
    const narrowReview=review && width>1 && width<768;
    if (explosion) {
      for (const [key, offset] of Object.entries(explosion.offsets)) {
        const interval=explosion.timing?.[key];
        const amount=interval ? smooth(...interval,current) : current;
        const travel=new T.Vector3(...offset);
        // Keep the same front-to-back separation while fitting wide print pairs on phones.
        if(narrowReview && (key==='label' || key==='print' || key==='name' || key==='logo')) travel.x*=explosion.mobilePrintSpread ?? .5;
        parts[key].position.copy(rest[key].p).addScaledVector(travel,amount);
        const scale=explosion.scales?.[key] ?? 1;
        parts[key].scale.copy(rest[key].s).multiplyScalar(1+(scale-1)*amount);
        const rotation=explosion.rotations?.[key];
        if (rotation) {
          rotationEuler.set(...rotation.map(v=>v*amount));
          capTilt.setFromEuler(rotationEuler); parts[key].quaternion.copy(rest[key].q).multiply(capTilt);
        }
      }
      if (appearance.clearLabel || appearance.carrierOpacity) {
        const [closed, open] = appearance.carrierOpacity || [.05, 1];
        const opacity = closed + (open - closed) * smooth(.03, .6, current);
        parts.label.traverse(o => {if (o.isMesh) {o.material.opacity = opacity; if(o.customDepthMaterial) o.customDepthMaterial.opacity=opacity*(dailyEmulsionV2 || goldenV2 ? .25 : 1);}});
      }
    } else if (pdrn) {
      const capOpen=smooth(.02,.72,current), linerOpen=smooth(.25,1,current);
      parts.closure.position.copy(rest.closure.p).add(new T.Vector3(-.18,3.45,0).multiplyScalar(capOpen));
      rotationEuler.set(-.68*capOpen,-Math.PI*1.25*capOpen,-.10*capOpen);
      capTilt.setFromEuler(rotationEuler); parts.closure.quaternion.copy(rest.closure.q).multiply(capTilt);
      parts.liner.position.copy(rest.liner.p).add(new T.Vector3(.06,1.41,0).multiplyScalar(linerOpen));
      rotationEuler.set(.16*linerOpen,.10*linerOpen,-.06*linerOpen);
      linerTilt.setFromEuler(rotationEuler); parts.liner.quaternion.copy(rest.liner.q).multiply(linerTilt);
    } else if (b5) {
      parts.dropper.position.copy(rest.dropper.p).y += 1.95*current;
      parts.label.position.copy(rest.label.p).addScaledVector(new T.Vector3(-1.4,.08,.65),current);
      parts.label.scale.copy(rest.label.s).multiplyScalar(1+.15*current);
      parts.label.traverse(o => {if (o.isMesh) o.material.opacity=.05+.95*smooth(.03,.6,current);});
    } else if (gentle) {
      parts.overcap.position.copy(rest.overcap.p).y += 3.15*current;
      parts.pump.position.copy(rest.pump.p).y += 2.15*current;
      parts.label.position.copy(rest.label.p).addScaledVector(new T.Vector3(-1.25,.08,.65),current);
      parts.label.scale.copy(rest.label.s).multiplyScalar(1+.15*current);
    } else if (golden) {
      parts.overcap.position.copy(rest.overcap.p).y += 3.95*current;
      parts.pump.position.copy(rest.pump.p).y += 1.85*current;
      parts.label.position.copy(rest.label.p).addScaledVector(new T.Vector3(-1.85,.08,.65),current);
      parts.label.scale.copy(rest.label.s).multiplyScalar(1+.15*current);
      parts.label.traverse(o => {if (o.isMesh) o.material.opacity=.05+.95*smooth(.03,.6,current);});
    } else if (pureVolume) {
      parts.pump.position.copy(rest.pump.p).y += 2.3*current;
      parts.label.position.copy(rest.label.p).addScaledVector(new T.Vector3(-1.65,.08,.65),current);
      parts.label.scale.copy(rest.label.s).multiplyScalar(1+.15*current);
      // The clear film should be readable in isolation without adding a paper patch at rest.
      parts.label.traverse(o => {if (o.isMesh) o.material.opacity=.05+.95*smooth(.03,.6,current);});
    } else if (woodland) {
      parts.closure.position.copy(rest.closure.p).y += 1.2*current;
      parts.label.position.copy(rest.label.p).addScaledVector(new T.Vector3(-1.50,.08,.65),current);
      parts.label.scale.copy(rest.label.s).multiplyScalar(1+.15*current);
    } else if (coastal) {
      parts.closure.position.copy(rest.closure.p).y += 2.8*current;
      parts.label.position.copy(rest.label.p).addScaledVector(new T.Vector3(-1.50,.08,.65),current);
      parts.label.scale.copy(rest.label.s).multiplyScalar(1+.15*current);
    } else if (moisture) {
      parts.pump.position.copy(rest.pump.p).y += 1.25*current;
      parts.label.position.copy(rest.label.p).addScaledVector(new T.Vector3(-1.25,.08,.65),current);
      parts.label.scale.copy(rest.label.s).multiplyScalar(1+.15*current);
    } else if (collection) {
      const offsets={closure:[0,.48,0],liner:[0,.24,0],stem:[0,.88,0],head:[0,1.28,0],overcap:[.10,2.30,0],outerpack:[-.22,.02,-.20]};
      for (const [key,xyz] of Object.entries(offsets)) if(parts[key]) parts[key].position.copy(rest[key].p).addScaledVector(new T.Vector3(...xyz),current);
    } else if (pump) {
      parts.closure.position.copy(rest.closure.p).y += .38*current;
      parts.stem.position.copy(rest.stem.p).y += .84*current;
      parts.head.position.copy(rest.head.p).y += 1.35*current;
    } else {
    const capOpen = smooth(.02, .65, current), linerOpen = smooth(.27, 1, current);
    parts.cap.position.copy(rest.cap.p); parts.cap.position.y += .100 * capOpen;
    parts.cap.position.x -= .006 * capOpen;
    rotationEuler.set(-.75*capOpen, -Math.PI*1.25*capOpen, -.12*capOpen);
    capTilt.setFromEuler(rotationEuler); parts.cap.quaternion.copy(rest.cap.q).multiply(capTilt);
    parts.liner.position.copy(rest.liner.p); parts.liner.position.y += .047 * linerOpen;
    parts.liner.position.x += .002 * linerOpen;
    rotationEuler.set(.19*linerOpen, .12*linerOpen, -.1*linerOpen);
    linerTilt.setFromEuler(rotationEuler); parts.liner.quaternion.copy(rest.liner.q).multiply(linerTilt);
    }
    if (!explosion) {
    parts.print.position.copy(rest.print.p);
    parts.print.position.x -= (pdrn ? 2.15 : b5 ? 3.1 : golden ? 3.8 : pureVolume ? 3.4 : woodland || coastal ? 3.1 : moisture || gentle ? 2.65 : pump || collection ? .63 : .025)*current;
    parts.print.position.y += (gentle ? .50 : b5 ? .10 : golden ? .18 : moisture || woodland || pureVolume || coastal ? .18 : pump || collection ? .10 : .004)*current;
    parts.print.position.z += (pdrn ? 1.10 : moisture || woodland || pureVolume || gentle || coastal || golden || b5 ? 1.65 : pump || collection ? .86 : .035)*current;
    parts.print.scale.copy(rest.print.s).multiplyScalar(1+(gentle || golden || b5 ? .95 : .45)*current);
    }
    const aspect = width/height;
    // At half-open the cap is already high; reserve headroom without changing
    // the approved part poses, progress timing, rotation or scroll controls.
    const intermediateHeadroom = Math.sin(Math.PI * current);
    const interpolate = pair => pair[0]+(pair[1]-pair[0])*current;
    const assemblyCenter = explosion ? interpolate(explosion.camera.centerY) : b5 ? 1.45+current*.75 : golden ? 1.45+current*1.9775 : pdrn ? 1.45+current*1.85+intermediateHeadroom*.25 : gentle ? 1.45+current*1.575 : moisture ? 1.45+current*.625 : woodland ? 1.45+current*.60 : pureVolume ? 1.45+current*1.15 : coastal ? 1.45+current*1.4 : pump || collection ? 1.48 + current*.65 : 1.25 + current*1.22 + intermediateHeadroom*.25;
    // Turn the assembly about its centre, so looking underneath does not
    // swing the jar out of the frame. The two translations cancel at rest.
    root.position.y = assemblyCenter;
    model.position.y = -assemblyCenter;
    root.rotation.set(pitch, yaw, 0);
    const tiltHeadroom = smooth(.2, 1.4, Math.abs(pitch)) * .7;
    shadow.material.opacity = 1 - smooth(.15, .7, Math.abs(pitch));
    let viewHeight = explosion ? Math.max(interpolate(explosion.camera.height)+tiltHeadroom,interpolate(explosion.camera.width)/aspect) : Math.max((b5 ? 4.2+current*2.1 : golden ? 4.2+current*3.8 : pdrn ? 4.2+current*4.3+intermediateHeadroom*1.3 : gentle ? 4.2+current*3.0 : moisture ? 4.2+current*.85 : woodland ? 4.2+current*.90 : pureVolume || coastal ? 4.2+current*2.3 : pump || collection ? 4.2 + current*2.0 : 4.2 + current*3.05 + intermediateHeadroom*1.2) + tiltHeadroom, (pdrn ? 4.25 : b5 ? 3.8+current*2.0 : golden ? 3.9+current*3.4 : pureVolume ? 3.8+current*3.4 : woodland || coastal ? 3.65+current*2.75 : moisture || gentle ? 3.65+current*2.15 : product.wide ? 4.8 : 3.65)/aspect);
    let centerY = assemblyCenter + focus;
    let centerX = explosion ? interpolate(explosion.camera.centerX) : b5 ? -1.65*current : golden ? -1.45*current : pureVolume ? -.75*current : woodland || coastal ? -.85*current : moisture || gentle ? -.65*current : 0;
    if(narrowReview || beachMagicV2 || goldenV2) {
      root.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(root),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
      centerX=center.x;centerY=center.y;
      viewHeight=Math.max(interpolate(explosion.camera.height),size.y+size.z*.105+.55,(size.x+.55)/aspect);
    }
    viewHeight /= zoom;
    centerX -= panX * viewHeight * aspect;
    centerY += panY * viewHeight;
    camera.left = -viewHeight*aspect/2; camera.right = viewHeight*aspect/2;
    camera.top = viewHeight/2; camera.bottom = -viewHeight/2;
    camera.position.set(centerX, centerY+(pdrn || moisture || woodland || pureVolume || gentle || coastal || golden || b5 || review ? 1.05 : 2.35), 10);
    camera.lookAt(centerX, centerY, 0); camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  function render(time = 0) {
    frame = 0;
    if (disposed || document.hidden) return;
    const dt = Math.min((time-lastTime)/1000, .06) || .016; lastTime = time;
    const ease = reduced ? 1 : 1-Math.exp(-dt*13);
    current += (target-current)*ease; yaw += (desiredYaw-yaw)*ease; pitch += (desiredPitch-pitch)*ease;
    zoom += (desiredZoom-zoom)*ease;
    try {pose();} catch (error) {dispose(); onError?.(error); return;}
    if (Math.abs(target-current)+Math.abs(desiredYaw-yaw)+Math.abs(desiredPitch-pitch)+Math.abs(desiredZoom-zoom) > .0002) invalidate();
  }
  function invalidate() { if (!frame && !disposed) frame = requestAnimationFrame(render); }
  const resize = () => {
    width = Math.max(host.clientWidth, 1); height = Math.max(host.clientHeight, 1);
    renderer.setSize(width, height); invalidate();
  };
  observer = new ResizeObserver(resize); observer.observe(host); resize();
  down = function(e) {
    if (e.button && e.button !== 0) return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: desiredYaw, pitch: desiredPitch, touch: e.pointerType==='touch' };
    if (!pointer.touch) canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  }
  move = function(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    const dx = e.clientX-pointer.x, dy = e.clientY-pointer.y;
    desiredYaw = pointer.yaw + dx*.015;
    if (!pointer.touch) desiredPitch = clamp(pointer.pitch + dy*.006, -Math.PI*.75, Math.PI*.75);
    invalidate();
  }
  up = function() { pointer = null; canvas.style.cursor = 'grab'; };
  lost = function(e) { e.preventDefault(); dispose(); onError?.(new Error('WebGL context lost')); };
  visible = function() { if (!document.hidden) { lastTime=0; invalidate(); } };
  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('webglcontextlost', lost); document.addEventListener('visibilitychange', visible);
  api = {
    setFinish(sceneName) {
      const assembly = assemblies.find(a => a.model.name === sceneName);
      if (!assembly) return;
      showAssembly(assembly); invalidate();
    },
    setProgress(p) { target = clamp(Number(p)||0, 0, 1); invalidate(); },
    orbitHand(dx, dy) {
      desiredYaw += clamp(dx, -.12, .12) * Math.PI * 2;
      desiredPitch = clamp(desiredPitch + clamp(dy, -.12, .12) * Math.PI, -Math.PI*.75, Math.PI*.75);
      invalidate();
    },
    setGrab(dx, dy, scale) {
      grabbed = true;
      desiredZoom = clamp(1.55 * scale, 1.2, 2.5);
      panX = clamp(dx, -.38, .38); panY = clamp(dy, -.38, .38);
      invalidate();
    },
    releaseGrab,
    resetView() { releaseGrab(); desiredYaw=0; desiredPitch=0; selected=null; focus=0; invalidate(); },
    rotate() { desiredYaw += Math.PI/2; invalidate(); },
    viewBottom() {
      desiredYaw=0; desiredPitch=-Math.PI/2-Math.atan2(pdrn || moisture || woodland || pureVolume || gentle || coastal || golden || b5 || review ? 1.05 : 2.35, 10);
      selected=null; focus=0; invalidate();
    },
    focusPart(key) {
      selected=key; desiredYaw=0; desiredPitch=key==='liner'?.16:key==='cap'?-.15:0;
      focus=key==='cap'?.25:key==='jar'?-.12:0; invalidate();
    },
    getState() { return {progress:target, renderedProgress:current, yaw, pitch, zoom, grabbed, panX, panY, selected, finish:product.finishes ? model.name : undefined, printOffset:parts.print.position.clone().sub(rest.print.p).toArray(), components:Object.keys(parts), meshes:renderer.info.render.calls, triangles:renderer.info.render.triangles}; },
    dispose,
  };
  host.__packagingScene=api;
  cancelAnimationFrame(frame); frame = 0;
  mark('firstFrameStart'); pose(); mark('firstFrame');
  onReady?.(); return api;
  } catch (error) {dispose(); throw error;}
}
