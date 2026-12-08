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
 * @returns {Promise<{setZoom: (zoom: number) => void, setDisaster: (destroyed: boolean, flooded: boolean, cracked: boolean) => void, setEconomy: (taxRate: number, savings: readonly number[]) => void, setServiceHappiness: (bonus: number) => void, hoverHouseAt: (clientX: number, clientY: number) => void, clearHouseHover: () => void, panByPixels: (deltaX: number, deltaY: number, viewportWidth: number, viewportHeight: number) => void, dispose: () => void} | null>}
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

    const addCountrysideHouse = ({ x, z, scale = 1, rotation = 0 }) => {
      const house = models.house.clone(true);
      house.scale.setScalar(scale);
      house.rotation.y = rotation;
      const bounds = new THREE.Box3().setFromObject(house);
      house.position.set(x, -bounds.min.y, z);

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
        let object = houseRaycaster.intersectObjects(scene.children.filter(child => child.visible && child !== floodwater && child !== groundCrack), true)[0]?.object;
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
        const nextX = THREE.MathUtils.clamp(cameraTarget.x + offset.x, -42, 42);
        const nextZ = THREE.MathUtils.clamp(cameraTarget.z + offset.z, -42, 42);
        offset.set(nextX - cameraTarget.x, 0, nextZ - cameraTarget.z);
        cameraTarget.add(offset);
        camera.position.add(offset);
        camera.lookAt(cameraTarget);
        renderer.render(scene, camera);
        updateHouseLabel();
      },
      dispose() {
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

