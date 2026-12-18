(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const model = window.NetworkLabModel;
  const nodes = model.nodes;
  const sceneElement = byId('scene');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const links = [['outside', 'edge'], ['edge', 'web'], ['web', 'inside'], ['inside', 'database'], ['inside', 'office']];
  const actionNames = { sent: '发出请求', allowed: '策略放行', denied: '策略拦截', delivered: '到达目标' };
  let events = [];
  let position = 0;
  let selected = 'outside';
  let timer = null;
  let view = null;
  let transitionStarted = 0;
  let frozenTime = null;

  function currentEvent() { return events[position - 1] || null; }
  function nodeById(id) { return nodes.find(node => node.id === id); }
  function packetLocation(time) {
    const event = currentEvent();
    const destination = nodeById(event?.node || events[0].node);
    const previous = nodeById(position > 1 ? events[position - 2].node : events[0].node);
    const fraction = reducedMotion.matches ? 1 : Math.min(1, ((frozenTime ?? time) - transitionStarted) / 650);
    return {
      from: previous, to: destination, fraction,
      action: event?.action || 'ready'
    };
  }

  function chooseDevice(id) {
    selected = id;
    byId('device-select').value = id;
    const node = nodeById(id);
    const details = byId('device-details');
    details.replaceChildren();
    for (const [tag, value] of [['strong', node.label], ['p', node.zone], ['p', node.address], ['p', node.service]]) {
      const element = document.createElement(tag);
      element.textContent = value;
      details.append(element);
    }
  }

  function stop(freeze = true) {
    if (timer !== null && freeze) frozenTime = performance.now();
    if (!freeze) frozenTime = null;
    clearInterval(timer);
    timer = null;
    byId('play').textContent = '播放';
  }

  function updateInterface() {
    const event = currentEvent();
    const packet = events[0].packet;
    byId('position').textContent = position + ' / ' + events.length;
    byId('progress').max = events.length;
    byId('progress').value = position;
    byId('previous').disabled = position === 0;
    byId('next').disabled = position === events.length;
    byId('source').textContent = packet.source;
    byId('destination').textContent = packet.destination;
    byId('protocol').textContent = packet.protocol + ' / ' + packet.port;
    byId('event-text').textContent = event ? event.text : '请求已经选定。点击下一步，观察它能否经过策略检查点。';
    byId('rule-result').textContent = event?.rule || '尚未检查';
    byId('rule-result').dataset.action = event?.action || 'ready';
    byId('event-list').replaceChildren(...events.map((item, index) => {
      const button = document.createElement('button');
      button.textContent = (index + 1) + '. ' + nodeById(item.node).label +
        (index < position ? ' · ' + actionNames[item.action] : '');
      if (position === index + 1) button.setAttribute('aria-current', 'step');
      button.onclick = () => goto(index + 1);
      return button;
    }));
  }

  function goto(value) {
    stop(false);
    position = Math.max(0, Math.min(events.length, value));
    transitionStarted = performance.now();
    if (currentEvent()) chooseDevice(currentEvent().node);
    updateInterface();
  }

  function rebuild() {
    stop(false);
    events = model.trace(byId('scenario').value, byId('allow-database').checked);
    position = 0;
    transitionStarted = performance.now();
    chooseDevice(events[0].node);
    updateInterface();
  }

  function create3D(canvas) {
    if (!window.Teaching3D) throw new Error('本地三维引擎未加载');
    const { THREE, OrbitControls } = window.Teaching3D;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setClearColor(0x172b3f);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x172b3f, 27, 65);
    const camera = new THREE.PerspectiveCamera(43, 1, .1, 100);
    camera.position.set(10, 10, 13);
    const controls = new OrbitControls(camera, canvas);
    let fitScale = 1;
    controls.enableDamping = !reducedMotion.matches;
    controls.dampingFactor = .12;
    controls.minDistance = 10;
    controls.maxDistance = 38;
    controls.maxPolarAngle = Math.PI * .48;
    controls.target.set(0, .6, 0);
    controls.update();
    controls.saveState();
    scene.add(new THREE.HemisphereLight(0xdcecff, 0x344b61, 2.5));
    const light = new THREE.DirectionalLight(0xffffff, 3.2);
    light.position.set(-3, 12, 8);
    scene.add(light);
    const material = (color, options = {}) => new THREE.MeshStandardMaterial({
      color, roughness: .5, metalness: .18, ...options
    });
    const meshFor = (geometry, color) => new THREE.Mesh(geometry, material(color));
    const groups = new Map();
    const rings = new Map();
    const pickable = [];

    function label(text, width = 3.2) {
      const textureCanvas = document.createElement('canvas');
      textureCanvas.width = Math.max(160, text.length * 36 + 36);
      textureCanvas.height = 80;
      const context = textureCanvas.getContext('2d');
      context.fillStyle = '#e6f1fb';
      context.font = '600 36px "Microsoft YaHei",sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(text, textureCanvas.width / 2, 40);
      const texture = new THREE.CanvasTexture(textureCanvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
      sprite.scale.set(width, width * textureCanvas.height / textureCanvas.width, 1);
      return sprite;
    }

    const zones = [
      { x: -7, width: 3.4, color: 0x52718e, name: '互联网' },
      { x: -1.6, width: 6, color: 0x286a97, name: 'DMZ' },
      { x: 5, width: 5.5, color: 0x4f6d8c, name: '内网' }
    ];
    for (const zone of zones) {
      const base = meshFor(new THREE.BoxGeometry(zone.width, .18, 7), zone.color);
      base.position.set(zone.x, -.12, .3);
      scene.add(base);
      const title = label(zone.name, 2.8);
      title.position.set(zone.x, .15, 4.4);
      scene.add(title);
    }
    for (const node of nodes) {
      const group = new THREE.Group();
      group.position.fromArray(node.position);
      const firewall = node.id === 'edge' || node.id === 'inside';
      let body;
      if (node.id === 'outside') {
        body = meshFor(new THREE.IcosahedronGeometry(.8, 1), 0x9cb8ce);
      } else if (firewall) {
        body = meshFor(new THREE.BoxGeometry(.58, 2.1, 1.5), 0xd3914c);
      } else if (node.id === 'database') {
        body = meshFor(new THREE.CylinderGeometry(.62, .62, 1.6, 32), 0x769ed4);
      } else {
        body = meshFor(new THREE.BoxGeometry(1.1, 1.4, .8), node.id === 'web' ? 0x64a8e3 : 0xa9bfd4);
      }
      group.add(body);
      if (firewall) {
        for (let index = 0; index < 4; index++) {
          const stripe = meshFor(new THREE.BoxGeometry(.61, .07, 1.53), 0x5f432d);
          stripe.position.y = -.7 + index * .45;
          group.add(stripe);
        }
      }
      const ring = new THREE.Mesh(new THREE.RingGeometry(.92, 1.04, 48), new THREE.MeshBasicMaterial({
        color: 0xffc47b, side: THREE.DoubleSide
      }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -node.position[1] + .14;
      ring.visible = false;
      group.add(ring);
      rings.set(node.id, ring);
      const title = label(node.label);
      title.position.y = node.id === 'inside' ? 2.15 : 1.6;
      group.add(title);
      group.traverse(object => { object.userData.nodeId = node.id; });
      // Transparent label rectangles should not intercept a click on a device.
      pickable.push(body);
      groups.set(node.id, group);
      scene.add(group);
    }
    for (const [source, destination] of links) {
      const points = [source, destination].map(id => new THREE.Vector3(...nodeById(id).position));
      const curve = new THREE.LineCurve3(points[0], points[1]);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 1, .035, 8, false), new THREE.MeshBasicMaterial({ color: 0x759dbb }));
      scene.add(tube);
    }
    const packet = new THREE.Mesh(new THREE.SphereGeometry(.2, 20, 16), new THREE.MeshBasicMaterial({ color: 0xffbe67 }));
    scene.add(packet);
    const raycaster = new THREE.Raycaster();
    let pointerStart = null;
    canvas.onpointerdown = event => { pointerStart = [event.clientX, event.clientY]; };
    canvas.onpointerup = event => {
      if (!pointerStart || Math.hypot(event.clientX - pointerStart[0], event.clientY - pointerStart[1]) > 6) return;
      const bounds = canvas.getBoundingClientRect();
      raycaster.setFromCamera(new THREE.Vector2(
        (event.clientX - bounds.left) / bounds.width * 2 - 1,
        -(event.clientY - bounds.top) / bounds.height * 2 + 1
      ), camera);
      const hit = raycaster.intersectObjects(pickable, false)[0];
      if (hit?.object.userData.nodeId) chooseDevice(hit.object.userData.nodeId);
      pointerStart = null;
    };
    const handleContextLoss = event => {
      event.preventDefault();
      stop();
      setTimeout(() => {
        if (canvas.isConnected) setMode('canvas2d', '三维上下文已丢失，已切换二维视图。');
      }, 0);
    };
    canvas.addEventListener('webglcontextlost', handleContextLoss);
    return {
      mode: 'webgl',
      resize(width, height) {
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        const nextScale = Math.max(1, 1.6 / camera.aspect);
        camera.position.sub(controls.target).multiplyScalar(nextScale / fitScale).add(controls.target);
        fitScale = nextScale;
        controls.minDistance = 10 * fitScale;
        controls.maxDistance = 38 * fitScale;
        controls.update();
        camera.updateProjectionMatrix();
      },
      draw(time) {
        controls.enableDamping = !reducedMotion.matches;
        controls.update();
        for (const [id, ring] of rings) {
          ring.visible = id === selected;
          ring.material.color.set(id === currentEvent()?.node && currentEvent()?.action === 'denied' ? 0xff716c : 0xffc47b);
        }
        const location = packetLocation(time);
        packet.position.fromArray(location.from.position).lerp(new THREE.Vector3(...location.to.position), location.fraction);
        // Keep the marker above device bodies at each inspection checkpoint.
        packet.position.y += 1.4;
        packet.position.x += .5;
        packet.material.color.set(location.action === 'denied' ? 0xff716c : 0xffbe67);
        packet.visible = position > 0;
        renderer.render(scene, camera);
      },
      resetCamera() {
        // Flush angular/pan deltas before applying the known classroom view.
        const damping = controls.enableDamping;
        controls.enableDamping = false;
        controls.update();
        controls.target.set(0, .6, 0);
        camera.position.set(10, 9.4, 13).multiplyScalar(fitScale).add(controls.target);
        controls.update();
        controls.saveState();
        controls.enableDamping = damping;
      },
      screenPoint(id) {
        const point = new THREE.Vector3(...nodeById(id).position).project(camera);
        return { x: (point.x + 1) / 2 * canvas.clientWidth, y: (1 - point.y) / 2 * canvas.clientHeight };
      },
      snapshot() {
        return { camera: camera.position.toArray().map(value => Number(value.toFixed(4))), renderCalls: renderer.info.render.calls };
      },
      dispose() {
        canvas.removeEventListener('webglcontextlost', handleContextLoss);
        controls.dispose();
        scene.traverse(object => {
          object.geometry?.dispose();
          for (const item of Array.isArray(object.material) ? object.material : [object.material]) {
            item?.map?.dispose();
            item?.dispose();
          }
        });
        renderer.forceContextLoss();
        renderer.dispose();
      }
    };
  }

  function create2D(canvas) {
    const context = canvas.getContext('2d');
    let width = 1;
    let height = 1;
    const coordinates = { outside: [.10, .50], edge: [.28, .50], web: [.46, .24], inside: [.63, .50], database: [.87, .24], office: [.87, .79] };
    const point = id => ({ x: width * coordinates[id][0], y: height * coordinates[id][1] });
    canvas.onclick = event => {
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      const found = nodes.find(node => Math.hypot(point(node.id).x - x, point(node.id).y - y) < 28);
      if (found) chooseDevice(found.id);
    };
    return {
      mode: 'canvas2d',
      resize(nextWidth, nextHeight) {
        width = nextWidth; height = nextHeight;
        const ratio = Math.min(devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
      },
      draw(time) {
        context.fillStyle = '#172b3f';
        context.fillRect(0, 0, width, height);
        for (const zone of [{ start: .02, end: .19, label: '互联网' }, { start: .23, end: .55, label: 'DMZ' }, { start: .59, end: .98, label: '内网' }]) {
          context.fillStyle = '#223d56';
          context.fillRect(width * zone.start, 35, width * (zone.end - zone.start), height - 75);
          context.fillStyle = '#aec5dc';
          context.font = '13px "Microsoft YaHei",sans-serif';
          context.textAlign = 'center';
          context.fillText(zone.label, width * (zone.start + zone.end) / 2, height - 15);
        }
        context.strokeStyle = '#789bb8';
        context.lineWidth = 2;
        for (const [source, destination] of links) {
          context.beginPath();
          context.moveTo(point(source).x, point(source).y);
          context.lineTo(point(destination).x, point(destination).y);
          context.stroke();
        }
        for (const node of nodes) {
          const location = point(node.id);
          context.beginPath();
          context.arc(location.x, location.y, 17, 0, Math.PI * 2);
          context.fillStyle = ['edge', 'inside'].includes(node.id) ? '#d3914c' : '#6ba6db';
          context.fill();
          if (selected === node.id) {
            context.strokeStyle = '#ffce89';
            context.lineWidth = 3;
            context.stroke();
          }
          context.fillStyle = '#e5f0fb';
          context.font = '12px "Microsoft YaHei",sans-serif';
          context.textAlign = 'center';
          context.fillText(node.label, Math.max(40, Math.min(width - 40, location.x)), location.y + 37);
        }
        if (position > 0) {
          const location = packetLocation(time);
          const from = point(location.from.id);
          const to = point(location.to.id);
          context.fillStyle = location.action === 'denied' ? '#ff716c' : '#ffbe67';
          context.beginPath();
          context.arc(from.x + (to.x - from.x) * location.fraction, from.y + (to.y - from.y) * location.fraction, 6, 0, Math.PI * 2);
          context.fill();
        }
      },
      resetCamera() {},
      screenPoint: point,
      snapshot: () => ({ camera: null, renderCalls: 0 }),
      dispose() {}
    };
  }

  function resize() {
    if (view) view.resize(Math.max(1, sceneElement.clientWidth), Math.max(1, sceneElement.clientHeight));
  }
  function setMode(mode, message) {
    view?.dispose();
    const canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '网络拓扑，设备也可通过旁边的选择框检查');
    sceneElement.replaceChildren(canvas);
    if (mode === 'webgl') {
      try {
        view = create3D(canvas);
      } catch {
        const fallbackCanvas = document.createElement('canvas');
        fallbackCanvas.tabIndex = 0;
        fallbackCanvas.setAttribute('aria-label', '二维网络拓扑');
        sceneElement.replaceChildren(fallbackCanvas);
        view = create2D(fallbackCanvas);
        message = 'WebGL 不可用，已切换二维视图。';
      }
    } else {
      view = create2D(canvas);
    }
    byId('renderer-status').textContent = message || (view.mode === 'webgl' ? 'WebGL 三维场景 · 本地运行' : '二维视图 · 同一策略模型');
    byId('view-mode').textContent = view.mode === 'webgl' ? '二维视图' : '三维视图';
    byId('camera-reset').disabled = view.mode !== 'webgl';
    resize();
  }

  for (const node of nodes) {
    const option = document.createElement('option');
    option.value = node.id;
    option.textContent = node.label;
    byId('device-select').append(option);
  }
  byId('device-select').onchange = event => chooseDevice(event.target.value);
  byId('scenario').onchange = rebuild;
  byId('allow-database').onchange = rebuild;
  byId('previous').onclick = () => goto(position - 1);
  byId('next').onclick = () => goto(position + 1);
  byId('reset').onclick = rebuild;
  byId('speed').onchange = () => stop();
  byId('progress').oninput = event => goto(Number(event.target.value));
  byId('camera-reset').onclick = () => view.resetCamera();
  byId('view-mode').onclick = () => setMode(view.mode === 'webgl' ? 'canvas2d' : 'webgl');
  byId('play').onclick = () => {
    if (timer) { stop(); return; }
    if (frozenTime !== null) transitionStarted += performance.now() - frozenTime;
    frozenTime = null;
    if (position === events.length) position = 0;
    byId('play').textContent = '暂停';
    updateInterface();
    timer = setInterval(() => {
      position += 1;
      transitionStarted = performance.now();
      chooseDevice(currentEvent().node);
      if (position >= events.length) stop(false);
      updateInterface();
    }, Number(byId('speed').value));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });
  const observer = new ResizeObserver(resize);
  observer.observe(sceneElement);
  rebuild();
  setMode('webgl');
  let lastFrame = 0;
  function frame(time) {
    if (!document.hidden && time - lastFrame >= 30) {
      view.draw(time);
      lastFrame = time;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  Object.defineProperty(window, 'Network3DClassroom', {
    value: Object.freeze({
      snapshot: () => structuredClone({
        renderer: view.mode, nodes: nodes.map(node => node.id), selected, position,
        playing: timer !== null, packetProgress: packetLocation(performance.now()).fraction,
        current: currentEvent(), ...view.snapshot()
      }),
      screenPoint: id => view.screenPoint(id)
    })
  });
})();
