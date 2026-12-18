import { objects, layerObjects } from './studio-model.js';

/** A real 3D book, geometry, ray picking and a movable camera; no remote assets. */
export function createSpatialScene(container, { select, cameraChanged, unavailable }) {
  const { THREE: T, OrbitControls } = globalThis.Teaching3D;
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
  renderer.setClearColor('#f0f0e7');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.domElement.setAttribute('aria-label', '可拖动旋转的三维教学立体书');
  container.append(renderer.domElement);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(35, 1, .1, 120);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false; controls.enablePan = true;
  controls.minDistance = 8; controls.maxDistance = 30;
  controls.minPolarAngle = .3; controls.maxPolarAngle = Math.PI / 2.15;
  const hemisphere = new T.HemisphereLight('#fffef6', '#b2bdad', 2.1); scene.add(hemisphere);
  const light = new T.DirectionalLight('#fff9e8', 2.4); light.position.set(-6, 14, 9); light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024); light.shadow.camera.left = -11; light.shadow.camera.right = 11;
  light.shadow.camera.top = 10; light.shadow.camera.bottom = -10; light.shadow.bias = -.001; scene.add(light);
  const fill = new T.DirectionalLight('#e3eef1', 1.0); fill.position.set(9, 5, -5); scene.add(fill);
  const root = new T.Group(); scene.add(root);
  const pickables = [], labels = [], geometries = new Set(), materials = new Set(), textures = new Set();
  const mat = (color, options = {}) => { const m = new T.MeshStandardMaterial({ color, roughness: .7, ...options }); materials.add(m); return m; };
  function mesh(geometry, material, parent, position = [0, 0, 0]) {
    geometries.add(geometry); const m = new T.Mesh(geometry, material); m.position.set(...position); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  function box(parent, size, position, color) { return mesh(new T.BoxGeometry(...size), mat(color), parent, position); }
  function textSprite(text, parent, position, width = 1.8, tone = '#344c41', background = '#ffffff') {
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 104;
    const c = canvas.getContext('2d'); c.fillStyle = background; c.beginPath(); c.roundRect(2, 2, 508, 100, 18); c.fill();
    c.font = '500 48px "Microsoft YaHei", sans-serif'; c.fillStyle = tone; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 256, 53, 480);
    const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace; textures.add(texture);
    const material = new T.SpriteMaterial({ map: texture, depthTest: false, toneMapped: false }); materials.add(material);
    const sprite = new T.Sprite(material); sprite.position.set(...position); sprite.scale.set(width, width * .203, 1); parent.add(sprite); labels.push(sprite);
    let previousText = text;
    sprite.userData.setText = next => {
      if (next === previousText) return; previousText = next;
      c.clearRect(0, 0, 512, 104); c.fillStyle = background; c.beginPath(); c.roundRect(2, 2, 508, 100, 18); c.fill();
      c.font = '500 42px "Noto Sans SC", "Microsoft YaHei", sans-serif'; c.fillStyle = tone; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(next, 256, 53, 480); texture.needsUpdate = true;
    };
    return sprite;
  }
  const floor = mesh(new T.PlaneGeometry(200, 200), mat('#f0f0e7'), scene, [0, -.16, 0]); floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
  const book = new T.Group(); root.add(book);
  box(book, [11.9, .14, 6.7], [0, .0, 0], '#315c4a');
  box(book, [5.76, .20, 6.42], [-2.94, .18, 0], '#e0dfcf');
  box(book, [5.76, .20, 6.42], [2.94, .18, 0], '#e0dfcf');
  box(book, [.13, .23, 6.4], [0, .2, 0], '#d2d4c5');
  function pageTexture(side, chapter = 'boundary') {
    const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 900;
    const c = canvas.getContext('2d'); c.fillStyle = '#fffef6'; c.fillRect(0, 0, 768, 900);
    c.fillStyle = '#577164'; c.font = '500 27px "Microsoft YaHei", sans-serif';
    c.fillText(chapter === 'boundary' ? side === 'left' ? '连接与边界' : '访问的条件' : side === 'left' ? '数据的层次' : '长度与填充', 55, 61);
    c.strokeStyle = '#c9d1bd'; c.lineWidth = 2; c.beginPath(); c.moveTo(55, 88); c.lineTo(710, 88); c.stroke();
    c.fillStyle = '#889486'; c.font = '22px "Microsoft YaHei", sans-serif';
    c.fillText(chapter === 'boundary' ? side === 'left' ? '从请求出发，逐步观察路径。' : '位置相邻，不代表权限相同。' : side === 'left' ? '从应用出发，逐层添加首部。' : '帧长达到下限时，需要填充。', 55, 784);
    c.fillStyle = '#c7d2c3';
    for (let i = 0; i < 3; i++) c.fillRect(55, 815 + i * 14, i === 2 ? 320 : 580, 3);
    const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace; textures.add(texture); return texture;
  }
  const pageMaterials = [];
  for (const [x, side] of [[-2.94, 'left'], [2.94, 'right']]) {
    const material = mat('#ffffff', { map: pageTexture(side), side: T.DoubleSide });
    pageMaterials.push({ material, boundary: material.map, layers: pageTexture(side, 'layers') });
    const page = mesh(new T.PlaneGeometry(5.76, 6.42), material, book, [x, .292, 0]);
    page.rotation.x = -Math.PI / 2; page.castShadow = false;
  }
  const network = new T.Group(), layers = new T.Group(); root.add(network, layers);
  const nodeGroups = new Map();
  for (const object of objects) {
    const group = new T.Group(); group.position.set(...object.position); network.add(group); nodeGroups.set(object.id, group);
    box(group, [1.35, .10, 1.2], [0, .05, 0], '#d6dfd0');
    const material = mat(object.color);
    if (object.id === 'database') {
      for (let i = 0; i < 3; i++) {
        mesh(new T.CylinderGeometry(.43, .43, .30, 40), material, group, [0, .32 + i * .35, 0]);
        mesh(new T.TorusGeometry(.43, .025, 8, 40), mat('#dce5ec'), group, [0, .47 + i * .35, 0]).rotation.x = Math.PI / 2;
      }
    } else if (object.id === 'gateway') {
      box(group, [1.25, 1.6, .28], [0, .85, 0], object.color);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) box(group, [.32, .27, .025], [-.4 + x * .4, .27 + y * .38, .16], y % 2 ? '#a66b3f' : '#dab389');
      textSprite('策略', group, [0, 1.91, 0], .75, '#6e452c');
    } else if (object.id === 'web') {
      for (let i = 0; i < 2; i++) {
        box(group, [.43, 1.3, .72], [-.27 + i * .55, .75, 0], object.color);
        for (let j = 0; j < 4; j++) box(group, [.29, .055, .018], [-.27 + i * .55, .4 + j * .21, .37], '#cae7d5');
      }
    } else {
      box(group, [.92, .65, .11], [0, .79, 0], '#526b66');
      box(group, [.78, .50, .022], [0, .81, .07], object.id === 'outside' ? '#b9d9e8' : '#d6dec0');
      box(group, [.12, .36, .12], [0, .31, 0], '#7c8a7c'); box(group, [.65, .06, .38], [0, .16, 0], '#9faa9d');
    }
    const nodeLabel = textSprite(object.label, group, object.id === 'office' ? [0, .18, 1.25] : [0, 2.3, 0], object.id === 'gateway' ? 2.2 : 2.4);
    nodeLabel.userData.owner = object.id;
    group.traverse(item => { if (item.isMesh) { item.userData.objectId = object.id; pickables.push(item); } });
  }
  const connections = [];
  function connect(from, to) {
    const a = new T.Vector3(...objects.find(item => item.id === from).position).add(new T.Vector3(0, .4, 0));
    const b = new T.Vector3(...objects.find(item => item.id === to).position).add(new T.Vector3(0, .4, 0));
    const middle = a.clone().lerp(b, .5); middle.y += .45;
    const curve = new T.QuadraticBezierCurve3(a, middle, b);
    connections.push({ from, to, mesh: mesh(new T.TubeGeometry(curve, 36, .028, 8, false), mat('#a8bda7'), network) });
  }
  connect('outside', 'web'); connect('web', 'gateway'); connect('outside', 'gateway'); connect('office', 'gateway'); connect('gateway', 'database');
  const packet = mesh(new T.SphereGeometry(.15, 20, 20), mat('#d99544', { emissive: '#9a6326', emissiveIntensity: .2 }), network);
  const halo = mesh(new T.TorusGeometry(.77, .035, 8, 48), mat('#315e4b'), network); halo.rotation.x = -Math.PI / 2;
  const layerGroups = [];
  for (let i = 0; i < 4; i++) {
    const group = new T.Group(); layers.add(group); layerGroups.push(group);
    box(group, [3.8 + i * .5, .30, 1.9 + i * .28], [0, 0, 0], layerObjects[i].color);
    const label = textSprite(layerObjects[i].label, group, [-3 - i * .1, .17, 0], 2.5);
    group.userData.label = label;
    label.userData.owner = layerObjects[i].id;
    group.traverse(item => { if (item.isMesh) { item.userData.objectId = layerObjects[i].id; pickables.push(item); } });
  }
  textSprite('首部 + 数据 + 校验', layers, [0, 3.7, -1.6], 3.2);
  let disposed = false, enabled = true, frame = 0, priorExpanded = null, fitScale = 1, selectedId = 'gateway';
  function resetView(kind = 'perspective') {
    const aspect = Math.max(container.clientWidth / Math.max(container.clientHeight, 1), .3);
    // The book spans 11.9 world units; reserve a 10% gutter in narrow frames.
    const scale = aspect < 1.32 ? 1.32 / aspect : 1;
    fitScale = scale;
    controls.maxDistance = 30 * scale;
    camera.position.set(...(kind === 'top' ? [0, 19 * scale, .3] : [8.5 * scale, 10.4 * scale, 12.8 * scale]));
    controls.target.set(0, .55, 0); controls.update();
    cameraChanged(camera.position.toArray().map(v => v.toFixed(2)).join(',')); request();
  }
  function resize() {
    const width = container.clientWidth, height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); request();
    const nextScale = camera.aspect < 1.32 ? 1.32 / camera.aspect : 1;
    if (Math.abs(nextScale - fitScale) > .001) {
      camera.position.sub(controls.target).multiplyScalar(nextScale / fitScale).add(controls.target);
      fitScale = nextScale; controls.maxDistance = 30 * fitScale; controls.update();
      cameraChanged(camera.position.toArray().map(value => value.toFixed(2)).join(','));
    }
  }
  function render() {
    frame = 0;
    if (disposed || !enabled) return;
    scene.updateMatrixWorld(true);
    const height = Math.max(container.clientHeight, 1);
    for (const label of labels) {
      const small = container.clientWidth < 480;
      label.visible = !small || label.userData.owner === selectedId;
      const position = label.getWorldPosition(new T.Vector3());
      const worldHeight = 2 * camera.position.distanceTo(position) * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) / height * 28;
      label.scale.set(worldHeight / .203, worldHeight, 1);
    }
    renderer.render(scene, camera);
  }
  function request() { if (!frame && !disposed && enabled) frame = requestAnimationFrame(render); }
  controls.addEventListener('change', () => { cameraChanged(camera.position.toArray().map(v => v.toFixed(2)).join(',')); request(); });
  let down;
  const pointerDown = event => down = [event.clientX, event.clientY];
  const pointerUp = event => {
    if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), camera);
    const visible = pickables.filter(item => { let p = item; while (p) { if (!p.visible) return false; p = p.parent; } return true; });
    const hit = ray.intersectObjects(visible)[0]; if (hit) select(hit.object.userData.objectId);
  };
  renderer.domElement.addEventListener('pointerdown', pointerDown); renderer.domElement.addEventListener('pointerup', pointerUp);
  const lost = event => { event.preventDefault(); unavailable('3D 上下文已丢失，已切换到可操作的关系图。刷新页面可重新尝试。'); };
  renderer.domElement.addEventListener('webglcontextlost', lost);
  const observer = new ResizeObserver(resize); observer.observe(container);
  resetView(); resize();
  return {
    update(state) {
      selectedId = state.selected;
      for (const page of pageMaterials) page.material.map = page[state.chapter];
      network.visible = state.chapter === 'boundary'; layers.visible = !network.visible;
      for (const [id, group] of nodeGroups) { const object = objects.find(item => item.id === id); group.position.y = object.position[1] + (state.expanded ? (id === 'gateway' ? 1.2 : .6) : 0); }
      if (priorExpanded !== state.expanded) {
        for (const connection of connections) {
          const a = nodeGroups.get(connection.from).position.clone().add(new T.Vector3(0, .4, 0));
          const b = nodeGroups.get(connection.to).position.clone().add(new T.Vector3(0, .4, 0));
          const middle = a.clone().lerp(b, .5); middle.y += .45;
          const old = connection.mesh.geometry; old.dispose(); geometries.delete(old);
          connection.mesh.geometry = new T.TubeGeometry(new T.QuadraticBezierCurve3(a, middle, b), 36, .028, 8, false); geometries.add(connection.mesh.geometry);
        }
        priorExpanded = state.expanded;
      }
      for (let i = 0; i < 4; i++) {
        layerGroups[i].position.set(0, .75 + (3 - i) * (state.expanded ? .9 : .33), .2);
        layerGroups[i].userData.label.position.set(-4.0, 3.5 - i * .90 - layerGroups[i].position.y, -.3);
      }
      if (network.visible) {
        const point = objects.find(item => item.id === state.event.node).position;
        packet.position.copy(nodeGroups.get(state.event.node).position).add(new T.Vector3(0, 1.9, 0));
        packet.material.color.set(state.event.action === 'denied' ? '#ba5b49' : '#d99544');
        const selected = objects.find(item => item.id === state.selected)?.position || point;
        halo.position.set(selected[0], .52, selected[2]);
      }
      for (let i = 0; i < layerGroups.length; i++) {
        layerGroups[i].scale.setScalar(state.selected === layerObjects[i].id ? 1.045 : 1);
        const bytes = state.sizes ? [state.sizes.payload, state.sizes.tcp, state.sizes.ip, state.sizes.frame][i] : null;
        layerGroups[i].userData.label.userData.setText(`${layerObjects[i].label}${bytes === null ? '' : ' · ' + bytes + ' B'}`);
        layerGroups[i].traverse(item => {
          if (item.isMesh) {
            if (bytes !== null) item.scale.x = Math.max(.10, bytes / state.sizes.frame) * 5.3 / (3.8 + i * .5);
            item.material.transparent = true; item.material.opacity = i <= state.step ? 1 : .27;
            item.material.emissive.set(i === state.step ? layerObjects[i].color : '#000000');
            item.material.emissiveIntensity = i === state.step ? .16 : 0;
          }
        });
      }
      request();
    }, resetView,
    setActive(value) { enabled = value; if (value) { resize(); request(); } else if (frame) { cancelAnimationFrame(frame); frame = 0; } },
    dispose() { disposed = true; observer.disconnect(); cancelAnimationFrame(frame); controls.dispose(); renderer.domElement.removeEventListener('webglcontextlost', lost); renderer.domElement.removeEventListener('pointerdown', pointerDown); renderer.domElement.removeEventListener('pointerup', pointerUp); for (const g of geometries) g.dispose(); for (const m of materials) m.dispose(); for (const texture of textures) texture.dispose(); renderer.dispose(); renderer.domElement.remove(); }
  };
}
