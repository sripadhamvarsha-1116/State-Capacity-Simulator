import { housePlacements, householdHappiness, householdPaychecks, initialHouseholdSavings } from './src/householdTaxes.ts';
import * as THREE from 'three';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

const capacities = [
  { key: 'revenue', name: 'Revenue', icon: '¤', value: 48, status: 'Developing', change: 'Tax compliance', delta: 0 },
  { key: 'goods', name: 'Public goods', icon: '⌂', value: 56, status: 'Developing', change: 'Service delivery', delta: 0 },
  { key: 'enforcement', name: 'Enforcement', icon: '⚖', value: 42, status: 'Fragile', change: 'Rule of law', delta: 0 },
  { key: 'information', name: 'Information', icon: '⌕', value: 34, status: 'Fragile', change: 'Population records', delta: 0 },
];

const events = [
  {
    category: 'PUBLIC WORKS · NORTH',
    title: 'The river road is failing',
    copy: 'Spring rains have damaged the main road connecting northern farms to the capital. Merchants warn that another season of delays will drive food prices higher.',
    facts: [['Affects', 'Food prices'], ['Region', 'North'], ['Time to act', 'This season']],
  },
  {
    category: 'CIVIC RECORDS · CAPITAL',
    title: 'The missing households',
    copy: 'Local officials estimate that thousands of households are absent from the tax rolls. Without better records, the treasury cannot plan fairly—or collect reliably.',
    facts: [['Affects', 'Tax fairness'], ['Region', 'Capital'], ['Time to act', 'This season']],
  },
  {
    category: 'PUBLIC ORDER · EAST',
    title: 'A law without local reach',
    copy: 'A new market-safety law has passed, but eastern towns say no inspectors have arrived. Merchants are asking whether the rules apply to everyone.',
    facts: [['Affects', 'Legal trust'], ['Region', 'East'], ['Time to act', 'This season']],
  },
  {
    category: 'HEALTH · SOUTH',
    title: 'Clinics are running short',
    copy: 'Rural clinics report dwindling medicine stocks. The ministry has funds to respond, but does not know which districts are most in need.',
    facts: [['Affects', 'Health access'], ['Region', 'South'], ['Time to act', 'This season']],
  },
];

const policies = [
  {
    id: 'repair', title: 'Fund a national response', cost: 42, costLabel: '¤ 42m',
    desc: 'Put central ministries in charge of a rapid response. Visible results, but less room in the treasury.',
    effects: { goods: 7, enforcement: 2, trust: 4, reach: 1 },
    result: 'A centrally coordinated team delivered an immediate response. Visible results raised confidence, though the treasury took a hit.',
  },
  {
    id: 'contract', title: 'Empower local officials', cost: 24, costLabel: '¤ 24m',
    desc: 'Give district councils funds and responsibility. Lower cost, but delivery depends on local oversight.',
    effects: { goods: 4, enforcement: 3, information: 2, trust: 2, reach: 2 },
    result: 'District councils delivered the response at lower cost. The approach strengthened local administration, though results varied by district.',
  },
  {
    id: 'survey', title: 'Survey affected communities', cost: 15, costLabel: '¤ 15m',
    desc: 'Gather local information before committing major funds. Better planning, but slower direct relief.',
    effects: { information: 8, revenue: 2, trust: -1, reach: 1 },
    result: 'Field teams gathered information to target future action. Planning is better informed, but direct relief has been delayed.',
  },
];

const state = {
  treasury: 240,
  trust: 54,
  reach: 46,
  receipts: 38,
  turn: 0,
  selected: 'repair',
  finished: false,
};

const seasonNames = ['Spring', 'Summer', 'Autumn', 'Winter'];

/**
 * @param {HTMLElement} viewport
 * @param {HTMLCanvasElement} canvas
 * @param {() => void} onFirstRender
 * @returns {Promise<{setZoom: (zoom: number) => void, setDisaster: (destroyed: boolean, flooded: boolean, cracked: boolean) => void, setEconomy: (taxRate: number, savings: readonly number[]) => void, setServiceHappiness: (bonus: number) => void, hoverHouseAt: (clientX: number, clientY: number) => void, clearHouseHover: () => void, panByPixels: (deltaX: number, deltaY: number, viewportWidth: number, viewportHeight: number) => void, setServices: (ids: readonly string[]) => void, dispose: () => void} | null>}
 */
export async function setupCityScene(viewport, canvas, onFirstRender = () => {}) {
  let renderer;

  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch (error) {
    console.warn('The 3D countryside map is unavailable; keeping the illustrated map.', error);
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Static scene: redraw the shadow map only when something that casts shadows changes.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#94d2f3');
  scene.fog = new THREE.Fog('#a5d9f3', 78, 150);

  const camera = new THREE.OrthographicCamera(-40, 40, 20, -20, 0.1, 180);
  camera.position.set(42, 52, 56);
  camera.lookAt(0, 0, 0);
  const cameraTarget = new THREE.Vector3(0, 0, 0);
  const households = new Map();
  const houseRaycaster = new THREE.Raycaster();
  let hoveredHousehold = null;
  let householdTaxRate = 25;
  let householdSavings = initialHouseholdSavings;
  let serviceHappiness = 0;
  let housesDestroyed = false;
  let animationFrame = 0;
  let removeBubbles = () => {};
  let lastFrameTime = 0;
  const animatedReveals = [];
  const walkers = [];
  // Keeps the camera over the town. The allowed area shrinks as you zoom out,
  // so you can never scroll off into empty sky.
  const clampCameraTarget = () => {
    const t = (camera.zoom - 0.65) / (2.6 - 0.65);
    const limitX = 10 + 20 * t;
    const limitZ = 8 + 16 * t;
    const nextX = THREE.MathUtils.clamp(cameraTarget.x, -limitX, limitX);
    const nextZ = THREE.MathUtils.clamp(cameraTarget.z, -limitZ, limitZ);
    if (nextX === cameraTarget.x && nextZ === cameraTarget.z) return;
    const offset = new THREE.Vector3(nextX - cameraTarget.x, 0, nextZ - cameraTarget.z);
    cameraTarget.add(offset);
    camera.position.add(offset);
    camera.lookAt(cameraTarget);
  };
  const houseLabel = document.createElement('div');
  houseLabel.className = 'house-economy-label';
  houseLabel.style.display = 'none';
  houseLabel.setAttribute('role', 'status');

  scene.add(new THREE.HemisphereLight('#fff1d2', '#4b6342', 2.1));
  const sunlight = new THREE.DirectionalLight('#fff0c7', 3.2);
  sunlight.position.set(-25, 45, 28);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(512, 512);
  sunlight.shadow.camera.left = -48;
  sunlight.shadow.camera.right = 48;
  sunlight.shadow.camera.top = 48;
  sunlight.shadow.camera.bottom = -48;
  sunlight.shadow.bias = -0.0004;
  scene.add(sunlight);

  const updateHouseLabel = () => {
    if (!hoveredHousehold) {
      houseLabel.style.display = 'none';
      return;
    }
    const rect = viewport.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const { house, roofHeight, houseIndex } = hoveredHousehold;
    const netWorth = householdSavings[houseIndex];
    const damaged = housesDestroyed;
    const labelHeight = damaged ? house.scale.y * 1.9 : roofHeight;
    const position = new THREE.Vector3(house.position.x, labelHeight, house.position.z).project(camera);
    const visible = Math.abs(position.x) <= 1 && Math.abs(position.y) <= 1 && Math.abs(position.z) <= 1;
    houseLabel.style.display = visible ? 'block' : 'none';
    houseLabel.style.left = `${(position.x * 0.5 + 0.5) * rect.width}px`;
    houseLabel.style.top = `${(-position.y * 0.5 + 0.5) * rect.height}px`;
    const happiness = householdHappiness(houseIndex, netWorth, householdTaxRate, serviceHappiness);
    const mood = happiness >= 68 ? '🙂 Happy' : happiness >= 42 ? '😐 Meh' : '😟 Sad';
    const damageLabel = damaged ? '<span class="house-economy-mood">Destroyed by tornado</span>' : '';
    const content = `${damageLabel}<span class="house-economy-mood">${mood} · ${Math.round(happiness)}%</span><span>$${Math.round(netWorth).toLocaleString()} in savings</span><br><span>$${householdPaychecks[houseIndex].toLocaleString()} salary per payday</span>`;
    if (houseLabel.innerHTML !== content) houseLabel.innerHTML = content;
  };

  const resizeScene = () => {
    const { width, height } = viewport.getBoundingClientRect();
    if (!width || !height) return;
    const aspect = width / height;
    const viewHeight = aspect < 0.9 ? 88 : 58;
    camera.left = -viewHeight * aspect / 2;
    camera.right = viewHeight * aspect / 2;
    camera.top = viewHeight / 2;
    camera.bottom = -viewHeight / 2;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
    updateHouseLabel();
  };
  const resizeObserver = new ResizeObserver(resizeScene);
  resizeObserver.observe(viewport);
  resizeScene();
  onFirstRender();

  const assetPath = '/assets/Obj/Obj/';
  const modelFiles = {
    grass: 'CountrySide-2-GroundTile2',
    path: 'CountrySide-3-GroundTile1',
    house: 'CountrySide-5-House',
    treeA: 'CountrySide-0-Vegetation3',
    treeB: 'CountrySide-1-Vegetation2',
    canopy: 'CountrySide-4-Vegetation1',
    shrubA: 'CountrySide-6-Vegetation5',
    shrubB: 'CountrySide-7-Vegetation4',
    rock: 'CountrySide-8-Rock',
  };

  try {
    const models = Object.fromEntries(await Promise.all(Object.entries(modelFiles).map(async ([key, file]) => {
      const materialLoader = new MTLLoader();
      materialLoader.setPath(assetPath);
      const materials = await materialLoader.loadAsync(`${file}.mtl`);
      materials.preload();
      const objectLoader = new OBJLoader();
      objectLoader.setMaterials(materials);
      const model = await objectLoader.loadAsync(`${assetPath}${file}.obj`);
      model.traverse((part) => {
        if (part.isMesh) {
          part.castShadow = key !== 'grass' && key !== 'path';
          part.receiveShadow = true;
        }
      });
      return [key, model];
    })));

    for (let row = -2; row <= 2; row += 1) {
      for (let column = -3; column <= 3; column += 1) {
        const tile = (row === 0 || column === 0 ? models.path : models.grass).clone(true);
        tile.position.set(column * 10, 0, row * 10);
        scene.add(tile);
      }
    }

    const place = (model, x, z, scale = 1, rotation = 0) => {
      const object = model.clone(true);
      object.scale.setScalar(scale);
      object.rotation.y = rotation;
      const bounds = new THREE.Box3().setFromObject(object);
      object.position.set(x, -bounds.min.y, z);
      scene.add(object);
    };

    const treeSpots = [
      [-31, -10, 'treeA'], [-31, 10, 'treeB'], [-24, 24, 'treeA'],
      [31, -10, 'treeB'], [31, 10, 'treeA'], [24, 24, 'treeB'],
    ];
    treeSpots.forEach(([x, z, kind], index) => {
      const size = kind === 'canopy' ? 2.5 : kind.startsWith('shrub') ? 3.2 : 4.2;
      place(models[kind], x, z, size, index * 0.71);
    });
    [[-21, -4], [23, -5], [-3, 21], [28, 14]].forEach(([x, z], index) => {
      place(models.rock, x, z, 2.6 + index % 2 * 0.6, index * 0.9);
    });

    const rubbleModel = new THREE.Group();
    const dirt = new THREE.MeshStandardMaterial({ color: '#554237', roughness: 1 });
    const plaster = new THREE.MeshStandardMaterial({ color: '#c4a489', roughness: 0.95 });
    const timber = new THREE.MeshStandardMaterial({ color: '#5d3927', roughness: 0.96 });
    const shingles = new THREE.MeshStandardMaterial({ color: '#99482f', roughness: 0.92 });
    const blockGeometry = new THREE.BoxGeometry(1, 1, 1);
    const chunkGeometry = new THREE.DodecahedronGeometry(1);
    const addRubblePart = (geometry, material, position, size, rotation = [0, 0, 0]) => {
      const part = new THREE.Mesh(geometry, material);
      part.position.set(...position);
      part.scale.set(...size);
      part.rotation.set(...rotation);
      part.castShadow = true;
      part.receiveShadow = true;
      rubbleModel.add(part);
    };

    addRubblePart(blockGeometry, dirt, [0, 0.21, 0], [7.2, 0.22, 4.5]);
    const wallOutline = new THREE.Shape([
      new THREE.Vector2(-2.8, 0), new THREE.Vector2(2.8, 0),
      new THREE.Vector2(2.8, 0.65), new THREE.Vector2(1.5, 0.4),
      new THREE.Vector2(0.8, 1.35), new THREE.Vector2(-0.1, 0.8),
      new THREE.Vector2(-1.3, 1.8), new THREE.Vector2(-2.8, 1.55),
    ]);
    const wallGeometry = new THREE.ExtrudeGeometry(wallOutline, { depth: 0.36, bevelEnabled: false });
    addRubblePart(wallGeometry, plaster, [0, 0.3, -1.85], [1, 1, 1]);
    addRubblePart(wallGeometry, plaster, [-3.1, 0.3, -0.6], [0.54, 0.72, 1], [0, -Math.PI / 2, 0.09]);
    addRubblePart(blockGeometry, shingles, [1.24, 0.87, 0.65], [3.3, 0.24, 2.15], [0.32, -0.4, 0.24]);
    addRubblePart(blockGeometry, timber, [-0.9, 0.65, 0.62], [3.9, 0.2, 0.29], [0.17, 0.77, -0.18]);
    addRubblePart(blockGeometry, timber, [-1.15, 0.72, -0.08], [3.25, 0.23, 0.24], [-0.33, -0.97, 0.26]);
    for (let index = 0; index < 8; index += 1) {
      const angle = index * 2.4;
      addRubblePart(chunkGeometry, index % 3 === 0 ? shingles : plaster,
        [Math.cos(angle) * (2 + index / 5), 0.38 + (index % 3) * 0.11, Math.sin(angle) * 1.65],
        [0.55, 0.39, 0.43], [angle, angle * 0.4, 0]);
    }

    const addGroundOverlay = (outline, material, height) => {
      const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = height;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    };
    const floodwater = addGroundOverlay([
      [-35, 15], [-25, 14], [-18, 17], [-10, 16], [-2, 13], [7, 16], [13, 13], [25, 16], [35, 15], [35, 25], [-35, 25],
    ], new THREE.MeshStandardMaterial({ color: '#529eb2', transparent: true, opacity: 0.62, roughness: 0.36, depthWrite: false }), 0.37);
    const groundCrack = addGroundOverlay([
      [-34, -10], [-24, -6], [-16, -7], [-8, -2], [1, -4], [11, 2], [20, 1], [33, 7],
      [20, 1.8], [11, 3.05], [1, -3.15], [-8, -1.05], [-16, -6.2], [-24, -5.4],
    ], new THREE.MeshStandardMaterial({ color: '#392820', roughness: 1 }), 0.38);

    // Measure the house model once instead of once per clone.
    const houseBounds = new THREE.Box3().setFromObject(models.house);
    const addCountrysideHouse = ({ x, z, scale = 1, rotation = 0 }) => {
      const house = models.house.clone(true);
      house.rotation.y = rotation;
      const bounds = { min: { y: houseBounds.min.y * scale }, max: { y: houseBounds.max.y * scale } };
      house.position.set(x, -bounds.min.y, z);
      // Houses grow in one after another, rippling out from the town centre.
      house.scale.setScalar(0.001);
      animatedReveals.push({ object: house, scale, delay: Math.hypot(x, z) * 14, baseY: -bounds.min.y });

      const houseIndex = households.size;
      const rubble = rubbleModel.clone(true);
      rubble.position.set(x, 0, z);
      rubble.scale.setScalar(scale);
      rubble.rotation.y = rotation + (houseIndex % 3 - 1) * 0.4;
      rubble.visible = false;
      rubble.userData.intactHouse = house;
      households.set(house, { house, rubble, roofHeight: bounds.max.y - bounds.min.y, houseIndex });
      scene.add(house, rubble);
    };

    housePlacements.forEach(([x,z,scale,rotation]) => addCountrysideHouse({x,z,scale,rotation}));

    viewport.appendChild(houseLabel);

    // ---- Villagers walking around town ----
    const groundTop = new THREE.Box3().setFromObject(models.grass).max.y;
    const villagers = new THREE.Group();
    villagers.name = 'villagers';
    scene.add(villagers);
    const bodyGeometry = new THREE.CylinderGeometry(0.28, 0.4, 1.05, 7);
    const headGeometry = new THREE.SphereGeometry(0.27, 8, 6);
    const legGeometry = new THREE.BoxGeometry(0.16, 0.5, 0.16);
    const skinTones = ['#f1c7a0', '#d9a273', '#a86d45', '#7a4b2c'].map(color => new THREE.MeshLambertMaterial({ color }));
    const clothing = ['#9c3d2e', '#5a9cc0', '#5f7a3a', '#c99a3b', '#b5703a', '#8a6a4a', '#3f6e66'].map(color => new THREE.MeshLambertMaterial({ color }));
    const trousers = new THREE.MeshLambertMaterial({ color: '#3b3128' });

    // Walkways: lanes between the house columns plus the main roads. Each edge is a
    // polyline; the centre detours around the town hall and plaza.
    const laneX = [-27.5, -20, -12, 12, 20, 27.5];
    const nodes = new Map();
    const node = (x, z) => {
      const key = `${x},${z}`;
      if (!nodes.has(key)) nodes.set(key, { x, z, edges: [] });
      return nodes.get(key);
    };
    const connect = (a, b, via = []) => {
      const points = [a, ...via.map(([x, z]) => ({ x, z })), b];
      a.edges.push({ to: b, points });
      b.edges.push({ to: a, points: [...points].reverse() });
    };
    for (const x of laneX) {
      connect(node(x, -24), node(x, 0));
      connect(node(x, 0), node(x, 24));
    }
    for (let i = 0; i < laneX.length - 1; i += 1) {
      const [a, b] = [laneX[i], laneX[i + 1]];
      if (a < 0 && b > 0) {
        // Around the plaza instead of through the hall in the middle.
        connect(node(a, 0), node(b, 0), [[-6, 0], [-6, -6], [6, -6], [6, 0]]);
        connect(node(a, 0), node(b, 0), [[-6, 0], [-6, 6.6], [-3.4, 13], [3.4, 13], [6, 6.6], [6, 0]]);
        connect(node(a, -24), node(b, -24), [[0, -24]]);
        connect(node(a, 24), node(b, 24), [[0, 24]]);
      } else {
        connect(node(a, -24), node(b, -24));
        connect(node(a, 24), node(b, 24));
        connect(node(a, 0), node(b, 0));
      }
    }
    const nodeList = [...nodes.values()];
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const policeBlue = new THREE.MeshLambertMaterial({ color: '#1f2f5c' });
    const badgeGold = new THREE.MeshLambertMaterial({ color: '#e3bd4a' });
    const censusPurple = new THREE.MeshLambertMaterial({ color: '#6b3fa0' });
    const paper = new THREE.MeshLambertMaterial({ color: '#f7f3e6' });
    const clipboardBrown = new THREE.MeshLambertMaterial({ color: '#8a5a2b' });
    const hatGeometry = new THREE.CylinderGeometry(0.2, 0.24, 0.32, 8);
    const brimGeometry = new THREE.CylinderGeometry(0.34, 0.34, 0.05, 10);
    const smallBox = new THREE.BoxGeometry(1, 1, 1);
    // role: undefined for townspeople, 'police' for officers, 'census' for census officials.
    const makeVillager = (index, role) => {
      const person = new THREE.Group();
      const shirt = role === 'police' ? policeBlue : role === 'census' ? censusPurple : clothing[index % clothing.length];
      const body = new THREE.Mesh(bodyGeometry, shirt);
      body.position.y = 1.0;
      const head = new THREE.Mesh(headGeometry, skinTones[(index * 3) % skinTones.length]);
      head.position.y = 1.78;
      const leftLeg = new THREE.Mesh(legGeometry, trousers);
      const rightLeg = new THREE.Mesh(legGeometry, trousers);
      leftLeg.position.set(-0.13, 0.25, 0);
      rightLeg.position.set(0.13, 0.25, 0);
      person.add(body, head, leftLeg, rightLeg);
      if (role === 'police') {
        // Tall navy hat with a brim and a gold badge.
        const hat = new THREE.Mesh(hatGeometry, policeBlue);
        hat.position.y = 2.08;
        const brim = new THREE.Mesh(brimGeometry, policeBlue);
        brim.position.y = 1.94;
        const badge = new THREE.Mesh(smallBox, badgeGold);
        badge.scale.set(0.14, 0.14, 0.04);
        badge.position.set(0.12, 1.22, 0.33);
        person.add(hat, brim, badge);
      } else if (role === 'census') {
        // Flat cap and a clipboard held out in front.
        const cap = new THREE.Mesh(brimGeometry, censusPurple);
        cap.scale.set(0.9, 2.2, 0.9);
        cap.position.y = 2.0;
        const board = new THREE.Mesh(smallBox, clipboardBrown);
        board.scale.set(0.42, 0.52, 0.04);
        board.position.set(0.18, 1.05, 0.42);
        board.rotation.x = -0.5;
        const sheet = new THREE.Mesh(smallBox, paper);
        sheet.scale.set(0.34, 0.42, 0.02);
        sheet.position.set(0.18, 1.07, 0.445);
        sheet.rotation.x = -0.5;
        person.add(cap, board, sheet);
      }
      person.scale.setScalar(role ? 1 : 0.85 + random() * 0.25);
      villagers.add(person);
      const start = nodeList[Math.floor(random() * nodeList.length)];
      const walker = {
        person, leftLeg, rightLeg, body, role,
        speed: 1.4 + random() * 1.1,
        lane: (random() - 0.5) * 1.6,
        phase: random() * Math.PI * 2,
        pause: random() * 2,
        from: start,
        points: [],
        segment: 0,
        progress: 0,
      };
      const chooseEdge = () => {
        const options = walker.from.edges.filter(edge => edge.to !== walker.previous);
        const edge = (options.length ? options : walker.from.edges)[Math.floor(random() * (options.length || walker.from.edges.length))];
        walker.previous = walker.from;
        walker.points = edge.points;
        walker.next = edge.to;
        walker.segment = 0;
        walker.progress = 0;
      };
      walker.chooseEdge = chooseEdge;
      chooseEdge();
      // Start somewhere along the first edge so people don't all begin on corners.
      walker.progress = random();
      walkers.push(walker);
    };
    for (let index = 0; index < 26; index += 1) makeVillager(index);

    // Police officers and census officials hired in the game walk the streets too.
    const staff = { police: [], census: [] };
    const setStaffCount = (role, count) => {
      const list = staff[role];
      while (list.length < count) {
        makeVillager(walkers.length, role);
        list.push(walkers[walkers.length - 1]);
      }
      while (list.length > count) {
        const walker = list.pop();
        villagers.remove(walker.person);
        walkers.splice(walkers.indexOf(walker), 1);
      }
    };

    // ---- Funded public services appear as real things in town ----
    // Pixel-art textures so new buildings match the blocky 8-bit look of the houses:
    // a tiny canvas per material, coloured pixel by pixel and drawn with no smoothing.
    const pixelTexture = (hex, pattern) => {
      const size = 16;
      const canvasEl = document.createElement('canvas');
      canvasEl.width = canvasEl.height = size;
      const ctx = canvasEl.getContext('2d');
      const base = new THREE.Color(hex);
      let n = hex.length * 97 + pattern.length * 13;
      const noise = () => { n = (n * 9301 + 49297) % 233280; return n / 233280; };
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          let shade = 0.9 + noise() * 0.2;
          if (pattern === 'brick') {
            const row = Math.floor(y / 4);
            const mortar = y % 4 === 3 || (x + (row % 2) * 4) % 8 === 7;
            if (mortar) shade = 1.35;
          } else if (pattern === 'plank') {
            if (y % 4 === 3) shade = 0.7;
            if ((x + Math.floor(y / 4) * 5) % 11 === 0) shade *= 0.85;
          } else if (pattern === 'shingle') {
            const row = Math.floor(y / 3);
            if (y % 3 === 2 || (x + (row % 2) * 2) % 4 === 3) shade = 0.72;
          } else if (pattern === 'stone') {
            const row = Math.floor(y / 5);
            if (y % 5 === 4 || (x + (row % 2) * 3) % 6 === 5) shade = 0.75;
          } else if (pattern === 'leaf') {
            shade = 0.75 + noise() * 0.5;
          }
          const c = base.clone().multiplyScalar(shade);
          ctx.fillStyle = `#${c.getHexString()}`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
      const texture = new THREE.CanvasTexture(canvasEl);
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    };
    const lambert = (color, pattern = 'noise', extra = {}) => new THREE.MeshLambertMaterial({ map: pixelTexture(color, pattern), ...extra });
    const box = new THREE.BoxGeometry(1, 1, 1);
    const pyramid = new THREE.ConeGeometry(0.71, 1, 4);
    pyramid.rotateY(Math.PI / 4);
    // Gabled roof (triangular prism) like the houses': 1 x 1 x 1, base at y = -0.5.
    const gable = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.5, -0.5), new THREE.Vector2(0.5, -0.5), new THREE.Vector2(0, 0.5)]), { depth: 1, bevelEnabled: false });
    gable.translate(0, 0, -0.5);
    const serviceMats = {
      plaster: lambert('#e8dcc2', 'plank'), brick: lambert('#b5654a', 'brick'), stone: lambert('#a9a39a', 'stone'), wood: lambert('#7a5236', 'plank'),
      roofRed: lambert('#9c3f2b', 'shingle'), roofBlue: lambert('#3f5f86', 'shingle'), roofGreen: lambert('#4f6f3c', 'shingle'), slate: lambert('#55585e', 'shingle'),
      glass: lambert('#9fc6d6'), door: lambert('#5a3a24', 'plank'), white: lambert('#e9e3d3', 'plank'), red: lambert('#c8322b'),
      gold: lambert('#d9b44a'), water: lambert('#5aa8c4'), leaf: lambert('#4f8a3c', 'leaf'), leafDark: lambert('#3d6e30', 'leaf'),
      paving: lambert('#cbbfa6', 'stone'), flowerA: lambert('#e2574c'), flowerB: lambert('#f2c14e'), flowerC: lambert('#b07cd6'),
      bookColors: ['#b8402f', '#2f6aa1', '#3c8a4e', '#d8a837', '#7b4aa0', '#e07b39'].map(c => lambert(c)),
    };
    // Compile the building material's shader now (while the map loads) so funding the
    // first service doesn't cause a hitch.
    const warmup = new THREE.Mesh(box, serviceMats.brick);
    scene.add(warmup);
    renderer.compile(scene, camera);
    scene.remove(warmup);
    const part = (group, geometry, material, [x, y, z], [sx, sy, sz] = [1, 1, 1], rotationY = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.y = rotationY;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    // A simple building: walls, pyramid roof, door and windows on the front (+z) face.
    const building = (group, { w, d, h, walls, roof, roofH = 1.6, y = 0 }) => {
      part(group, box, walls, [0, y + h / 2, 0], [w, h, d]);
      part(group, gable, roof, [0, y + h + roofH / 2, 0], [w * 1.12, roofH, d * 1.12]);
      part(group, box, serviceMats.door, [0, y + 0.75, d / 2 + 0.03], [0.8, 1.5, 0.08]);
      for (const wx of [-w / 3, w / 3]) part(group, box, serviceMats.glass, [wx, y + h * 0.6, d / 2 + 0.03], [0.7, 0.6, 0.06]);
    };
    const tree = (group, x, z, size = 1) => {
      part(group, box, serviceMats.wood, [x, 0.6 * size, z], [0.25 * size, 1.2 * size, 0.25 * size]);
      // Blocky voxel crown: a big cube with a smaller one on top.
      const leaves = size > 1 ? serviceMats.leafDark : serviceMats.leaf;
      part(group, box, leaves, [x, 1.7 * size, z], [1.5 * size, 1.1 * size, 1.5 * size]);
      part(group, box, leaves, [x, 2.5 * size, z], [0.9 * size, 0.6 * size, 0.9 * size]);
    };
    const redCross = (group, [x, y, z], size = 1) => {
      part(group, box, serviceMats.white, [x, y, z], [1.2 * size, 1.2 * size, 0.1]);
      part(group, box, serviceMats.red, [x, y, z + 0.06], [0.8 * size, 0.25 * size, 0.06]);
      part(group, box, serviceMats.red, [x, y, z + 0.06], [0.25 * size, 0.8 * size, 0.06]);
    };
    const bookStack = (group, x, z, rotation = 0) => {
      // A little cart of colourful books outside the library.
      const cart = new THREE.Group();
      part(cart, box, serviceMats.wood, [0, 0.55, 0], [1.4, 0.12, 0.7]);
      for (const [lx, lz] of [[-0.6, -0.28], [0.6, -0.28], [-0.6, 0.28], [0.6, 0.28]]) part(cart, box, serviceMats.wood, [lx, 0.27, lz], [0.08, 0.55, 0.08]);
      for (let i = 0; i < 9; i += 1) {
        const height = 0.32 + (i % 3) * 0.07;
        part(cart, box, serviceMats.bookColors[i % 6], [-0.58 + i * 0.145, 0.61 + height / 2, 0], [0.12, height, 0.5]);
      }
      cart.position.set(x, 0, z);
      cart.rotation.y = rotation;
      group.add(cart);
    };

    const serviceBuilders = {
      education(group) {
        // Schoolhouse with a bell tower and a flag.
        building(group, { w: 3.9, d: 3.4, h: 2.4, walls: serviceMats.brick, roof: serviceMats.roofRed });
        part(group, box, serviceMats.white, [0, 4.4, 0], [0.9, 1.0, 0.9]);
        part(group, gable, serviceMats.roofRed, [0, 5.3, 0], [1.2, 0.8, 1.2]);
        part(group, box, serviceMats.gold, [0, 4.4, 0.46], [0.36, 0.36, 0.04]);
        part(group, box, serviceMats.wood, [1.9, 1.6, 2.2], [0.08, 3.2, 0.08]);
        part(group, box, serviceMats.roofBlue, [2.25, 2.9, 2.2], [0.7, 0.45, 0.04]);
        return { x: 31, z: -16, rotation: -Math.PI / 2, kids: 3 };
      },
      library(group) {
        // Columned library with book carts and an open-book sign.
        building(group, { w: 3.9, d: 3.4, h: 2.6, walls: serviceMats.stone, roof: serviceMats.slate, roofH: 1.2 });
        for (const cx of [-1.6, -0.55, 0.55, 1.6]) part(group, box, serviceMats.white, [cx, 1.25, 1.95], [0.3, 2.5, 0.3]);
        part(group, box, serviceMats.white, [0, 2.6, 1.95], [4.0, 0.2, 0.5]);
        part(group, box, serviceMats.white, [-0.42, 4.25, 0.3], [0.8, 0.6, 0.06], 0.35);
        part(group, box, serviceMats.white, [0.42, 4.25, 0.3], [0.8, 0.6, 0.06], -0.35);
        part(group, box, serviceMats.bookColors[0], [0, 4.25, 0.32], [0.08, 0.62, 0.08]);
        bookStack(group, -1.2, 3.0, 0.1);
        bookStack(group, 1.3, 3.1, -0.15);
        return { x: -31, z: -16, rotation: Math.PI / 2, kids: 2 };
      },
      healthcare(group) {
        // Small clinic with a red cross.
        building(group, { w: 3.8, d: 3.0, h: 2.2, walls: serviceMats.white, roof: serviceMats.roofBlue, roofH: 1.2 });
        redCross(group, [0, 2.9, 1.55], 0.9);
        return { x: 31, z: 16, rotation: -Math.PI / 2, kids: 2 };
      },
      hospital(group) {
        // Two-storey hospital with a big red cross on top.
        part(group, box, serviceMats.white, [0, 2.2, 0], [4.6, 4.4, 3.6]);
        part(group, box, serviceMats.slate, [0, 4.5, 0], [4.8, 0.2, 3.8]);
        for (const row of [1.4, 3.2]) for (const wx of [-1.6, -0.55, 0.55, 1.6]) part(group, box, serviceMats.glass, [wx, row, 1.82], [0.6, 0.7, 0.06]);
        part(group, box, serviceMats.glass, [0, 0.8, 1.82], [1.4, 1.6, 0.06]);
        redCross(group, [0, 5.4, 0], 1.3);
        return { x: -31, z: 16, rotation: Math.PI / 2, kids: 3 };
      },
      water(group) {
        // Water tower on stilts.
        for (const [lx, lz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) part(group, box, serviceMats.wood, [lx, 2, lz], [0.18, 4, 0.18]);
        part(group, new THREE.CylinderGeometry(1.4, 1.4, 1.8, 8), serviceMats.water, [0, 4.9, 0]);
        part(group, new THREE.ConeGeometry(1.55, 0.8, 8), serviceMats.roofBlue, [0, 6.2, 0]);
        part(group, box, serviceMats.water, [0, 0.4, 1.6], [1.2, 0.5, 0.8]);
        return { x: -8.6, z: -3.4, rotation: 0, kids: 2 };
      },
      transit(group) {
        // Tram stop shelter; the tram itself moves up and down the north road.
        part(group, box, serviceMats.wood, [0, 1.1, 0], [2.4, 0.08, 1.2]);
        part(group, box, serviceMats.roofGreen, [0, 2.2, 0], [2.6, 0.12, 1.4]);
        for (const lx of [-1.1, 1.1]) part(group, box, serviceMats.wood, [lx, 1.1, -0.5], [0.1, 2.2, 0.1]);
        part(group, box, serviceMats.glass, [0, 1.4, -0.55], [2.2, 1.4, 0.05]);
        part(group, box, serviceMats.gold, [1.4, 2.5, 0.4], [0.5, 0.5, 0.06]);
        const tram = new THREE.Group();
        part(tram, box, serviceMats.roofGreen, [0, 1.0, 0], [1.6, 1.3, 3.6]);
        part(tram, box, serviceMats.gold, [0, 0.45, 0], [1.65, 0.2, 3.65]);
        part(tram, box, serviceMats.white, [0, 1.75, 0], [1.7, 0.15, 3.7]);
        for (const tz of [-1.1, 0, 1.1]) for (const tx of [-0.81, 0.81]) part(tram, box, serviceMats.glass, [tx, 1.15, tz], [0.04, 0.5, 0.7]);
        for (const rx of [-0.45, 0.45]) part(scene, box, serviceMats.stone, [rx, groundTop + 0.03, -15.5], [0.12, 0.06, 17]);
        // The shadow map only redraws when the static scene changes, so moving things don't cast shadows.
        tram.traverse(mesh => { mesh.castShadow = false; });
        tram.position.set(0, groundTop, -15);
        scene.add(tram);
        tram.userData.ride = (time) => {
          const t = (Math.sin(time * 0.35) + 1) / 2;
          tram.position.z = -22.5 + t * 14;
        };
        movers.push(tram);
        return { x: 3.4, z: -15.5, rotation: -Math.PI / 2, kids: 3 };
      },
      roads(group) {
        // Pave every walkway.
        const seen = new Set();
        for (const n of nodeList) for (const edge of n.edges) {
          for (let i = 0; i < edge.points.length - 1; i += 1) {
            const [a, b] = [edge.points[i], edge.points[i + 1]];
            const key = [a.x, a.z, b.x, b.z].map(v => v.toFixed(1)).sort().join();
            if (seen.has(key)) continue;
            seen.add(key);
            const length = Math.hypot(b.x - a.x, b.z - a.z);
            const slab = part(group, box, serviceMats.paving, [(a.x + b.x) / 2, 0.02, (a.z + b.z) / 2], [2.4, 0.05, length + 2.4], Math.atan2(b.x - a.x, b.z - a.z));
            slab.castShadow = false;
          }
        }
        return { x: 0, z: 0, rotation: 0, kids: 1, flat: true };
      },
      parks(group) {
        // Trees, flower beds and benches.
        for (const [x, z, size] of [[32.6, 0, 1.2], [-32.6, 0, 1.2], [-3.8, -9.5, 1], [3.8, -9.5, 1], [-3.8, -22, 1.1], [7.8, 3.6, 1]]) tree(group, x, z, size);
        const flowers = [serviceMats.flowerA, serviceMats.flowerB, serviceMats.flowerC];
        for (const [bx, bz] of [[-3.6, -13], [-3.6, -17.5], [9.6, 2.6]]) {
          part(group, box, serviceMats.wood, [bx, 0.15, bz], [1.4, 0.3, 2.4]);
          for (let i = 0; i < 8; i += 1) part(group, box, flowers[i % 3], [bx - 0.4 + (i % 2) * 0.8, 0.42, bz - 0.9 + Math.floor(i / 2) * 0.6], [0.3, 0.3, 0.3]);
        }
        for (const [bx, bz, r] of [[-2.5, -15.2, Math.PI / 2], [9.2, 5.2, 0]]) {
          part(group, box, serviceMats.wood, [bx, 0.45, bz], [1.6, 0.1, 0.5], r);
          part(group, box, serviceMats.wood, [bx, 0.22, bz], [1.4, 0.45, 0.1], r);
        }
        return { x: 0, z: 0, rotation: 0, kids: 3, flat: true };
      },
      drainage(group) {
        // Stone storm channels and grates; floods cover less of town.
        for (const cx of [-4.7, 4.7]) {
          part(group, box, serviceMats.stone, [cx, 0.03, -15], [0.9, 0.06, 18]);
          part(group, box, serviceMats.water, [cx, 0.07, -15], [0.45, 0.04, 18]);
        }
        for (const gx of [-12, 12, -20, 20]) part(group, box, serviceMats.slate, [gx, 0.05, 1.6], [1, 0.06, 0.7]);
        return { x: 0, z: 0, rotation: 0, kids: 1, flat: true, onBuild: () => setFloodLevel() };
      },
    };
    const movers = [];
    const builtServices = new Map();
    let drainageBuilt = false;
    const setFloodLevel = () => {
      drainageBuilt = builtServices.has('drainage');
      // Drained flood: the water only reaches the southern edge of town.
      const shrink = drainageBuilt ? 0.45 : 1;
      floodwater.scale.y = shrink;
      floodwater.position.z = 25 * (1 - shrink); // keep the southern edge where it is
    };
    const buildService = (id) => {
      const builder = serviceBuilders[id];
      if (!builder || builtServices.has(id)) return;
      const group = new THREE.Group();
      const placement = builder(group);
      group.position.set(placement.x, groundTop, placement.z);
      group.rotation.y = placement.rotation;
      group.name = 'service';
      scene.add(group);
      builtServices.set(id, group);
      if (!placement.flat) {
        group.scale.setScalar(0.001);
        animatedReveals.push({ object: group, scale: 1, delay: performance.now() - revealStart });
      }
      for (let i = 0; i < placement.kids; i += 1) makeVillager(walkers.length + 1);
      placement.onBuild?.();
      renderer.shadowMap.needsUpdate = true;
    };

    const stepWalkers = (dt, time) => {
      for (const walker of walkers) {
        if (walker.pause > 0) {
          walker.pause -= dt;
          walker.leftLeg.rotation.x = 0;
          walker.rightLeg.rotation.x = 0;
          continue;
        }
        let distance = walker.speed * dt;
        let a = walker.points[walker.segment];
        let b = walker.points[walker.segment + 1];
        while (distance > 0) {
          const length = Math.hypot(b.x - a.x, b.z - a.z) || 0.0001;
          const remaining = (1 - walker.progress) * length;
          if (distance < remaining) {
            walker.progress += distance / length;
            distance = 0;
          } else {
            distance -= remaining;
            walker.segment += 1;
            walker.progress = 0;
            if (walker.segment >= walker.points.length - 1) {
              walker.from = walker.next;
              walker.chooseEdge();
              if (random() < 0.25) walker.pause = 0.8 + random() * 2.5;
            }
            a = walker.points[walker.segment];
            b = walker.points[walker.segment + 1];
          }
        }
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length = Math.hypot(dx, dz) || 1;
        // Offset sideways so each person keeps to their own side of the path.
        const sideX = -dz / length * walker.lane;
        const sideZ = dx / length * walker.lane;
        const x = a.x + dx * walker.progress + sideX;
        const z = a.z + dz * walker.progress + sideZ;
        const stride = Math.sin(time * walker.speed * 5 + walker.phase);
        walker.person.position.set(x, groundTop + Math.abs(stride) * 0.06, z);
        const targetAngle = Math.atan2(dx, dz);
        let turn = targetAngle - walker.person.rotation.y;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        walker.person.rotation.y += turn * Math.min(1, dt * 10);
        walker.leftLeg.rotation.x = stride * 0.55;
        walker.rightLeg.rotation.x = -stride * 0.55;
      }
    };

    // ---- Occasional mood bubbles above villagers ----
    // Every few seconds one villager says how they feel. The emoji reflects the town's
    // real mood: average household happiness, tax pressure, services and disasters.
    const bubbles = [];
    let nextBubbleAt = performance.now() + 4000;
    const moodEmojis = {
      thrilled: ['😄', '🎉', '🥳', '😍', '👍'],
      happy: ['🙂', '😊', '👍', '☀️', '🎶'],
      meh: ['😐', '🤔', '😑', '🫤', '🤷'],
      upset: ['😠', '😤', '😒', '🙄', '👎'],
      furious: ['😡', '🤬', '💢', '😤', '🔥'],
    };
    const townMood = () => {
      let total = 0;
      for (let i = 0; i < householdSavings.length; i += 1) total += householdHappiness(i, householdSavings[i], householdTaxRate, serviceHappiness);
      return total / householdSavings.length;
    };
    const pickEmoji = (speaker) => {
      if (speaker?.role === 'police') return ['👮', '🚨', '🫡', '👀'][Math.floor(random() * 4)];
      if (speaker?.role === 'census') return ['📋', '📝', '📊', '🔢'][Math.floor(random() * 4)];
      // A little personal variation so not everyone agrees.
      const mood = townMood() + (random() - 0.5) * 24;
      if (housesDestroyed || floodwater.visible || groundCrack.visible) {
        if (random() < 0.6) return ['😱', '🏚️', '😢', '🆘', '😰'][Math.floor(random() * 5)];
      }
      if (householdTaxRate > 35 && random() < 0.45) return ['💸', '😤', '🧾', '😩'][Math.floor(random() * 4)];
      if (serviceHappiness > 8 && random() < 0.3) return ['📚', '🏥', '🚋', '🌳', '💧'][Math.floor(random() * 5)];
      const list = mood >= 75 ? moodEmojis.thrilled : mood >= 60 ? moodEmojis.happy : mood >= 45 ? moodEmojis.meh : mood >= 30 ? moodEmojis.upset : moodEmojis.furious;
      return list[Math.floor(random() * list.length)];
    };
    const headPosition = new THREE.Vector3();
    const updateBubbles = (now) => {
      if (now >= nextBubbleAt && bubbles.length < 2 && walkers.length) {
        nextBubbleAt = now + 5000 + random() * 4000;
        const speaker = walkers[Math.floor(random() * walkers.length)];
        if (!bubbles.some(bubble => bubble.walker === speaker)) {
          const element = document.createElement('div');
          element.className = 'villager-bubble';
          element.setAttribute('aria-hidden', 'true');
          element.textContent = pickEmoji(speaker);
          viewport.appendChild(element);
          requestAnimationFrame(() => element.classList.add('is-visible'));
          bubbles.push({ element, walker: speaker, until: now + 2600 });
        }
      }
      if (!bubbles.length) return;
      const rect = viewport.getBoundingClientRect();
      for (let i = bubbles.length - 1; i >= 0; i -= 1) {
        const bubble = bubbles[i];
        if (now > bubble.until) {
          bubble.element.classList.remove('is-visible');
          if (now > bubble.until + 250) {
            bubble.element.remove();
            bubbles.splice(i, 1);
          }
          continue;
        }
        const person = bubble.walker.person;
        headPosition.set(person.position.x, person.position.y + 2.2 * person.scale.y, person.position.z).project(camera);
        const onScreen = Math.abs(headPosition.x) <= 1 && Math.abs(headPosition.y) <= 1;
        bubble.element.style.display = onScreen ? 'block' : 'none';
        bubble.element.style.left = `${(headPosition.x * 0.5 + 0.5) * rect.width}px`;
        bubble.element.style.top = `${(-headPosition.y * 0.5 + 0.5) * rect.height}px`;
      }
    };
    removeBubbles = () => bubbles.forEach(bubble => bubble.element.remove());

    // ---- Render loop: animates the house reveal and the villagers ----
    const revealStart = performance.now();
    const easeOutBack = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
    const animate = (now) => {
      animationFrame = requestAnimationFrame(animate);
      const dt = lastFrameTime ? Math.min((now - lastFrameTime) / 1000, 0.1) : 0;
      lastFrameTime = now;
      if (animatedReveals.length) {
        const elapsed = now - revealStart;
        for (let i = animatedReveals.length - 1; i >= 0; i -= 1) {
          const reveal = animatedReveals[i];
          const t = Math.min(1, Math.max(0, (elapsed - reveal.delay) / 420));
          const grow = t === 0 ? 0.001 : easeOutBack(t);
          reveal.object.scale.setScalar(reveal.scale * Math.max(0.001, grow));
          if (t >= 1) {
            reveal.object.scale.setScalar(reveal.scale);
            animatedReveals.splice(i, 1);
          }
        }
        renderer.shadowMap.needsUpdate = true;
      }
      stepWalkers(dt, now / 1000);
      for (const mover of movers) mover.userData.ride(now / 1000);
      updateBubbles(now);
      renderer.render(scene, camera);
      if (hoveredHousehold) updateHouseLabel();
    };
    animationFrame = requestAnimationFrame(animate);

    try {
      const kitObjPath = `${assetPath}Medieval Village MegaKit[Standard]/OBJ/`;
      const kitTexturePath = `${assetPath}Medieval Village MegaKit[Standard]/TexturesOptimized/`;
      const textureLoader = new THREE.TextureLoader();
      const kitTextureFiles = {
        MI_Brick: 'T_Brick_BaseColor.webp',
        MI_Plaster: 'T_Plaster_BaseColor.webp',
        MI_RockTrim: 'T_RockTrim_BaseColor.webp',
        MI_RoundTiles: 'T_RoundTiles_BaseColor.webp',
        MI_UnevenBrick: 'T_UnevenBrick_BaseColor.webp',
        MI_WoodTrim: 'T_WoodTrim_BaseColor.webp',
      };
      const kitMaterials = Object.fromEntries(await Promise.all(Object.entries(kitTextureFiles).map(async ([name, file]) => {
        const map = await textureLoader.loadAsync(`${kitTexturePath}${file}`);
        map.colorSpace = THREE.SRGBColorSpace;
        return [name, new THREE.MeshStandardMaterial({ map, roughness: 0.94, side: THREE.DoubleSide })];
      })));
      kitMaterials.MI_WoodTrim_Wear = kitMaterials.MI_WoodTrim;
      kitMaterials.MI_Vine = new THREE.MeshStandardMaterial({ color: '#526b3e', roughness: 1, side: THREE.DoubleSide });
      kitMaterials.MI_WindowGlass = new THREE.MeshStandardMaterial({
        color: '#b8c9bd', roughness: 0.28, metalness: 0.08, transparent: true, opacity: 0.48,
        side: THREE.DoubleSide,
      });
      const kitModels = new Map();
      const loadKitOBJ = async (name) => {
        if (kitModels.has(name)) return kitModels.get(name);
        const model = await new OBJLoader().loadAsync(`${kitObjPath}${name}.obj`);
        model.traverse((part) => {
          if (!part.isMesh) return;
          const sourceMaterials = Array.isArray(part.material) ? part.material : [part.material];
          part.material = sourceMaterials.map((material) => kitMaterials[material.name] ?? kitMaterials.MI_WoodTrim);
          part.castShadow = true;
          part.receiveShadow = true;
        });
        kitModels.set(name, model);
        return model;
      };
      const cloneKitOBJ = (name) => kitModels.get(name).clone(true);
      const villageProps = Object.fromEntries(await Promise.all([
        ['wagon', 'Prop_Wagon'],
        ['crate', 'Prop_Crate'],
        ['fence', 'Prop_WoodenFence_Single'],
        ['vine', 'Prop_Vine4'],
      ].map(async ([key, file]) => [key, await loadKitOBJ(file)])));

      const placeVillageProp = (model, x, z, scale = 1, rotation = 0) => {
        const object = model.clone(true);
        object.scale.setScalar(scale);
        object.rotation.y = rotation;
        const bounds = new THREE.Box3().setFromObject(object);
        object.position.set(x, -bounds.min.y, z);
        scene.add(object);
      };

      placeVillageProp(villageProps.wagon, 2, 22, 1.9, 0);
      placeVillageProp(villageProps.wagon, -3, 24, 1.6, Math.PI / 2);
      placeVillageProp(villageProps.wagon, 4, 25, 1.1, Math.PI / 2);
      [[5, 21], [6, 21], [-5, 25], [-4, 21], [7, 24], [5, 25]].forEach(([x, z]) => {
        placeVillageProp(villageProps.crate, x, z, 1.5);
      });
      [
        [-3, 18, 0], [0, 18, 0], [3, 18, 0],
        [-3, 26, 0], [0, 26, 0], [3, 26, 0],
        [-4.5, 22, Math.PI / 2], [4.5, 22, Math.PI / 2],
      ].forEach(([x, z, rotation]) => placeVillageProp(villageProps.fence, x, z, 1.5, rotation));

      const marketRoof = await loadKitOBJ('Roof_RoundTiles_8x12');
      const roofScale = 0.55;
      const marketCenter = { x: 0, z: 22 };
      marketRoof.scale.setScalar(roofScale);
      marketRoof.position.set(marketCenter.x, 2.75, marketCenter.z);
      scene.add(marketRoof);

      const marketPostMaterial = new THREE.MeshStandardMaterial({ color: '#765337', roughness: 0.95 });
      const marketPostGeometry = new THREE.CylinderGeometry(0.15, 0.2, 2.55, 6);
      for (const xOffset of [-2.4, 2.4]) {
        for (const zOffset of [-3.2, 3.2]) {
          const post = new THREE.Mesh(marketPostGeometry, marketPostMaterial);
          post.position.set(marketCenter.x + xOffset, 1.275, marketCenter.z + zOffset);
          post.castShadow = true;
          post.receiveShadow = true;
          scene.add(post);
        }
      }

      const houseModules = {
        plaster: {
          door: 'Wall_Plaster_Door_Round',
          window: 'Wall_Plaster_Window_Wide_Round',
          plain: 'Wall_Plaster_Straight_Base',
          doorModel: 'Door_1_Round',
          windowModel: 'Window_Wide_Round1',
        },
        brick: {
          door: 'Wall_UnevenBrick_Door_Round',
          window: 'Wall_UnevenBrick_Window_Wide_Round',
          plain: 'Wall_UnevenBrick_Straight',
          doorModel: 'Door_1_Round',
          windowModel: 'Window_Wide_Round1',
        },
        timber: {
          door: 'Wall_Plaster_Door_Flat',
          window: 'Wall_Plaster_Window_Wide_Flat',
          plain: 'Wall_Plaster_WoodGrid',
          doorModel: 'Door_1_Flat',
          windowModel: 'Window_Wide_Flat1',
        },
      };
      await Promise.all([
        ...Object.values(houseModules).flatMap((modules) => Object.values(modules)),
        'Roof_RoundTiles_4x4', 'Floor_Brick', 'Window_Wide_Round1', 'Door_1_Round',
        'Window_Wide_Flat1', 'Door_1_Flat', 'Roof_Dormer_RoundTile',
        'Prop_Chimney', 'Prop_Chimney2', 'Roof_RoundTiles_6x6', 'Roof_RoundTiles_8x8', 'Roof_Tower_RoundTiles',
      ].map(loadKitOBJ));

      const civicPlaza = new THREE.Group();
      for (let tileX = -4; tileX <= 4; tileX += 1) {
        for (let tileZ = -4; tileZ <= 4; tileZ += 1) {
          if (Math.abs(tileX) <= 1 && Math.abs(tileZ) <= 1) continue;
          const paving = cloneKitOBJ('Floor_Brick');
          paving.position.set(tileX * 2, 0.025, tileZ * 2);
          civicPlaza.add(paving);
        }
      }
      scene.add(civicPlaza);

      const civicHall = new THREE.Group();
      const addCivicWall = (name, x, z, rotation, y = 0) => {
        const wall = cloneKitOBJ(name);
        wall.position.set(x, y, z);
        wall.rotation.y = rotation;
        civicHall.add(wall);
      };
      const addCivicFloor = (y) => {
        for (let x = -2; x <= 2; x += 2) {
          for (let z = -2; z <= 2; z += 2) {
            const floor = cloneKitOBJ('Floor_Brick');
            floor.position.set(x, y, z);
            civicHall.add(floor);
          }
        }
      };
      addCivicFloor(0.06);
      addCivicWall(houseModules.plaster.door, 0, 3, 0);
      addCivicWall(houseModules.brick.window, -2, 3, 0);
      addCivicWall(houseModules.brick.window, 2, 3, 0);
      addCivicWall(houseModules.plaster.plain, 0, -3, Math.PI);
      addCivicWall(houseModules.brick.window, -2, -3, Math.PI);
      addCivicWall(houseModules.brick.window, 2, -3, Math.PI);
      for (const z of [-2, 0, 2]) {
        addCivicWall(houseModules.brick.window, -3, z, -Math.PI / 2);
        addCivicWall(houseModules.plaster.window, 3, z, Math.PI / 2);
      }

      addCivicFloor(3.06);
      addCivicWall(houseModules.plaster.window, 0, 3, 0, 3);
      addCivicWall(houseModules.plaster.window, -2, 3, 0, 3);
      addCivicWall(houseModules.plaster.window, 2, 3, 0, 3);
      addCivicWall(houseModules.plaster.window, 0, -3, Math.PI, 3);
      addCivicWall(houseModules.plaster.window, -2, -3, Math.PI, 3);
      addCivicWall(houseModules.plaster.window, 2, -3, Math.PI, 3);
      for (const z of [-2, 0, 2]) {
        addCivicWall(houseModules.plaster.window, -3, z, -Math.PI / 2, 3);
        addCivicWall(houseModules.plaster.window, 3, z, Math.PI / 2, 3);
      }

      const hallRoof = cloneKitOBJ('Roof_RoundTiles_8x8');
      hallRoof.position.y = 6;
      civicHall.add(hallRoof);
      const towerWalls = [
        [0, 2, 0], [0, -2, Math.PI], [-2, 0, -Math.PI / 2], [2, 0, Math.PI / 2],
      ];
      towerWalls.forEach(([x, z, rotation]) => {
        addCivicWall(houseModules.plaster.window, x, z, rotation, 8.4);
      });
      const towerRoof = cloneKitOBJ('Roof_Tower_RoundTiles');
      towerRoof.position.y = 11.25;
      towerRoof.scale.setScalar(0.9);
      civicHall.add(towerRoof);
      civicHall.position.set(0, 0, 0);
      scene.add(civicHall);

      const stairMaterial = new THREE.MeshStandardMaterial({ color: '#b7aa8b', roughness: 0.92 });
      for (let step = 0; step < 4; step += 1) {
        const stair = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 0.62), stairMaterial);
        stair.position.set(0, 0.12 + step * 0.24, 4.05 + step * 0.58);
        stair.castShadow = true;
        stair.receiveShadow = true;
        civicHall.add(stair);
      }

      const fountainStone = new THREE.MeshStandardMaterial({ color: '#c4b99e', roughness: 0.84 });
      const fountainWater = new THREE.MeshStandardMaterial({ color: '#70baca', roughness: 0.23, metalness: 0.16 });
      const fountain = new THREE.Group();
      const fountainBase = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.35, 0.38, 12), fountainStone);
      fountainBase.position.y = 0.19;
      fountain.add(fountainBase);
      const fountainLip = new THREE.Mesh(new THREE.TorusGeometry(2.03, 0.16, 8, 16), fountainStone);
      fountainLip.rotation.x = Math.PI / 2;
      fountainLip.position.y = 0.48;
      fountain.add(fountainLip);
      const fountainPool = new THREE.Mesh(new THREE.CylinderGeometry(1.91, 1.91, 0.08, 12), fountainWater);
      fountainPool.position.y = 0.4;
      fountain.add(fountainPool);
      const fountainStem = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 1.15, 8), fountainStone);
      fountainStem.position.y = 0.98;
      fountain.add(fountainStem);
      const fountainBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 0.24, 10), fountainStone);
      fountainBowl.position.y = 1.58;
      fountain.add(fountainBowl);
      const fountainFinial = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), new THREE.MeshStandardMaterial({ color: '#d8b665', metalness: 0.55, roughness: 0.3 }));
      fountainFinial.position.y = 1.85;
      fountain.add(fountainFinial);
      fountain.position.set(0, 0, 9.6);
      fountain.traverse((part) => {
        if (part.isMesh) {
          part.castShadow = true;
          part.receiveShadow = true;
        }
      });
      scene.add(fountain);

      viewport.dataset.villageKitReady = 'true';
    } catch (error) {
      console.warn('The Medieval Village kit props could not be loaded; keeping the countryside scene.', error);
    }

    viewport.dataset.sceneReady = 'true';
    resizeScene();
    return {
      setEconomy(taxRate, savings) {
        householdTaxRate = taxRate;
        householdSavings = savings;
        updateHouseLabel();
      },
      setStaff(policeOfficers, censusOfficials) {
        // One visible officer per hiring round (each hire is a squad of five), capped so
        // the streets don't get crowded.
        setStaffCount('police', Math.min(12, Math.ceil(policeOfficers / 5)));
        setStaffCount('census', Math.min(10, censusOfficials));
      },
      setServices(ids) {
        ids.forEach(buildService);
      },
      setServiceHappiness(bonus) {
        serviceHappiness = bonus;
        updateHouseLabel();
      },
      setDisaster(destroyed, flooded, cracked) {
        if (housesDestroyed === destroyed && floodwater.visible === flooded && groundCrack.visible === cracked) return;
        housesDestroyed = destroyed;
        for (const { house, rubble } of households.values()) {
          house.visible = !destroyed;
          rubble.visible = destroyed;
        }
        floodwater.visible = flooded;
        groundCrack.visible = cracked;
        renderer.shadowMap.needsUpdate = true;
        hoveredHousehold = null;
        updateHouseLabel();
        resizeScene();
      },
      hoverHouseAt(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        houseRaycaster.setFromCamera(new THREE.Vector2(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          1 - ((clientY - rect.top) / rect.height) * 2,
        ), camera);
        let object = houseRaycaster.intersectObjects(scene.children.filter(child => child.visible && child !== floodwater && child !== groundCrack && child.name !== 'villagers' && child.name !== 'service'), true)[0]?.object;
        while (object && object.parent !== scene) object = object.parent;
        hoveredHousehold = households.get(object?.userData.intactHouse ?? object) ?? null;
        updateHouseLabel();
      },
      clearHouseHover() {
        hoveredHousehold = null;
        updateHouseLabel();
      },
      setZoom(zoom) {
        camera.zoom = Math.max(0.65, Math.min(2.6, zoom));
        camera.updateProjectionMatrix();
        clampCameraTarget();
        resizeScene();
      },
      panByPixels(deltaX, deltaY, viewportWidth, viewportHeight) {
        if (!viewportWidth || !viewportHeight) return;
        const worldUnitsPerPixel = (camera.top - camera.bottom) / camera.zoom / viewportHeight;
        const screenRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const screenUpOnGround = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        screenUpOnGround.y = 0;
        screenUpOnGround.normalize();
        const offset = screenRight.multiplyScalar(-deltaX * worldUnitsPerPixel)
          .add(screenUpOnGround.multiplyScalar(deltaY * worldUnitsPerPixel));
        offset.y = 0;
        cameraTarget.add(offset);
        camera.position.add(offset);
        camera.lookAt(cameraTarget);
        clampCameraTarget();
        renderer.render(scene, camera);
        updateHouseLabel();
      },
      dispose() {
        cancelAnimationFrame(animationFrame);
        removeBubbles();
        resizeObserver.disconnect();
        houseLabel.remove();
        households.clear();
        hoveredHousehold = null;
        scene.traverse((object) => {
          if (!object.isMesh) return;
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        });
        renderer.dispose();
      },
    };
  } catch (error) {
    renderer.dispose();
    console.warn('The 3D countryside assets could not be loaded; keeping the illustrated map.', error);
    return null;
  }
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function renderCapacities() {
  capacityGrid.innerHTML = capacities.map((item) => {
    const status = item.value >= 70 ? 'Established' : item.value >= 45 ? 'Developing' : 'Fragile';
    return `<article class="capacity-card">
      <div class="capacity-top"><span class="capacity-name">${item.name}</span><span class="capacity-icon" aria-hidden="true">${item.icon}</span></div>
      <div class="capacity-value-row"><span class="capacity-value">${item.value}</span><span class="capacity-status">/ 100 · ${status}</span></div>
      <div class="meter" role="meter" aria-label="${item.name} capacity" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${item.value}"><span class="meter-fill" style="width:${item.value}%"></span></div>
      <div class="capacity-foot"><span>${item.change}</span><strong aria-label="${item.delta > 0 ? 'Increased' : item.delta < 0 ? 'Decreased' : 'No change'} this turn">${item.delta > 0 ? '+' : ''}${item.delta}</strong></div>
    </article>`;
  }).join('');
}

function renderPolicies() {
  policyList.innerHTML = policies.map((policy) => `
    <button class="policy-option" type="button" role="radio" aria-checked="${state.selected === policy.id}" data-policy="${policy.id}">
      <span class="radio-mark" aria-hidden="true"></span>
      <span><span class="policy-name">${policy.title}</span><span class="policy-desc">${policy.desc}</span></span>
      <span class="policy-cost">${policy.costLabel}<small>estimated cost</small></span>
    </button>`).join('');
  policyList.querySelectorAll('.policy-option').forEach((button) => {
    button.addEventListener('click', () => {
      state.selected = button.dataset.policy;
      renderPolicies();
      policyList.querySelector(`[data-policy="${state.selected}"]`).focus();
    });
  });
}

function renderEvent() {
  const event = events[state.turn % events.length];
  document.querySelector('#event-category').textContent = event.category;
  document.querySelector('#briefing-title').textContent = event.title;
  document.querySelector('#event-copy').textContent = event.copy;
  document.querySelector('#event-facts').innerHTML = event.facts.map(([label, value]) => `<span class="fact-chip"><strong>${label}:</strong> ${value}</span>`).join('');
}

function renderOverview() {
  const year = Math.floor(state.turn / 4) + 1;
  const season = seasonNames[state.turn % 4];
  document.querySelector('#turn-label').innerHTML = `Year ${year} <span>·</span> ${season}`;
  document.querySelectorAll('.turn-track i').forEach((segment, index) => {
    segment.classList.toggle('active', index <= state.turn % 8);
  });
  document.querySelector('#treasury-value').textContent = `¤ ${state.treasury}`;
  document.querySelector('#treasury-value-side').textContent = `¤ ${state.treasury}`;
  document.querySelector('#treasury-meter').style.width = `${clamp(state.treasury / 3)}%`;
  const reserve = state.treasury >= 160 ? 'Comfortable' : state.treasury >= 80 ? 'Tight' : 'Critical';
  document.querySelector('#reserve-label').textContent = reserve;
  document.querySelector('#receipts-value').innerHTML = `¤ ${state.receipts}m <small>/ turn</small>`;
  document.querySelector('#receipts-value-side').innerHTML = `¤ ${state.receipts}m <small>/ turn</small>`;
  document.querySelector('#reach-value').textContent = `${state.reach}%`;
  document.querySelector('#trust-value').textContent = state.trust;
  document.querySelector('#trust-value-side').textContent = state.trust;
  const trustLabel = state.trust >= 70 ? 'Growing confidence' : state.trust >= 45 ? 'Cautiously hopeful' : 'Losing confidence';
  document.querySelector('#trust-label').textContent = trustLabel;
  const quarter = ['01', '04', '07', '10'][state.turn % 4];
  document.querySelector('#timeline-date').textContent = `01 · ${quarter} · ${1900 + year - 1}`;
}

function render() {
  renderCapacities();
  renderPolicies();
  renderEvent();
  renderOverview();
}

function implementDecision() {
  if (state.finished) {
    state.turn = 0;
    state.treasury = 240;
    state.trust = 54;
    state.reach = 46;
    state.receipts = 38;
    state.finished = false;
    capacities.forEach((item, index) => {
      item.value = [48, 56, 42, 34][index];
      item.delta = 0;
    });
    state.selected = 'repair';
    document.querySelector('#result-banner').hidden = true;
    document.querySelector('#advance-label').textContent = 'Implement decision';
    render();
    return;
  }

  const policy = policies.find((item) => item.id === state.selected);
  if (!policy) return;
  if (policy.cost > state.treasury) {
    showResult('Treasury cannot cover this decision', 'Choose a lower-cost response or wait for the next turn’s tax receipts.');
    return;
  }

  state.treasury -= policy.cost;
  for (const [key, effect] of Object.entries(policy.effects)) {
    if (key === 'trust') state.trust = clamp(state.trust + effect);
    else if (key === 'reach') state.reach = clamp(state.reach + effect);
    else {
      const capacity = capacities.find((item) => item.key === key);
      if (capacity) {
        capacity.value = clamp(capacity.value + effect);
        capacity.delta = effect;
      }
    }
  }
  state.turn += 1;
  state.treasury = Math.min(300, state.treasury + state.receipts);
  state.receipts = Math.max(20, Math.round(38 + (capacities[0].value - 48) * 0.35));
  const campaignOver = state.turn >= 8;
  showResult(campaignOver ? 'Your first term is complete' : 'Decision implemented', campaignOver ? `${policy.result} You completed an eight-turn term. Review your capacity indicators, then begin another term if you like.` : policy.result);
  if (campaignOver) {
    state.finished = true;
    document.querySelector('#advance-label').textContent = 'Start a new term';
  }
  render();
}

function showResult(title, message) {
  const banner = document.querySelector('#result-banner');
  banner.innerHTML = `<strong>${title}</strong>${message}`;
  banner.hidden = false;
  banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

