/**
 * Minecraft Idea - 3D Voxel Editor
 * Main Application Logic
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ========================================
// Block Colors (Minecraft-inspired)
// ========================================

const BLOCK_COLORS = [
    { name: '草', color: 0x7CFC00 },
    { name: '土', color: 0x8B4513 },
    { name: '石', color: 0x808080 },
    { name: '木', color: 0xDEB887 },
    { name: '水', color: 0x4169E1 },
    { name: '砂', color: 0xF4D03F },
    { name: 'レンガ', color: 0xB22222 },
    { name: '雪', color: 0xFFFAFA },
    { name: '黒曜石', color: 0x1C1C1C },
    { name: '金', color: 0xFFD700 },
    { name: 'ダイヤ', color: 0x00CED1 },
    { name: 'ネザー', color: 0x8B0000 },
];

// ========================================
// Application State
// ========================================

let scene, camera, renderer, controls;
let raycaster, mouse;
let gridHelper, groundPlane;
let selectedColor = BLOCK_COLORS[0].color;
let voxels = new Map(); // key: "x,y,z", value: mesh
let rollOverMesh; // Ghost block preview
let isShiftDown = false;

// Click vs Drag detection
let pointerDownPos = { x: 0, y: 0 };
let pointerDownTime = 0;
const CLICK_THRESHOLD = 5; // pixels
const CLICK_TIME_THRESHOLD = 300; // ms

// Camera keyboard control
const CAMERA_ROTATE_SPEED = 0.05; // radians per keypress
const CAMERA_ZOOM_SPEED = 2;

const GRID_SIZE = 32;
const VOXEL_SIZE = 1;

// ========================================
// Initialization
// ========================================

function init() {
    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a2e);
    scene.fog = new THREE.Fog(0x1a1a2e, 50, 150);

    // Camera
    const container = document.getElementById('canvasContainer');
    const aspect = container.clientWidth / container.clientHeight;
    camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 1000);
    camera.position.set(20, 20, 20);
    camera.lookAt(0, 0, 0);

    // Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Controls - use right button for orbit, left for block placement
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 5;
    controls.maxDistance = 100;
    controls.maxPolarAngle = Math.PI / 2 - 0.1;
    // Change mouse buttons: Left for pan (disabled), Middle for dolly, Right for rotate
    controls.mouseButtons = {
        LEFT: null, // Disable left button for controls
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE
    };

    // Raycaster for mouse picking
    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();

    // Lights
    setupLights();

    // Grid and Ground
    setupGrid();

    // Roll-over mesh (ghost preview)
    setupRollOverMesh();

    // Event listeners
    setupEventListeners();

    // UI
    setupUI();

    // Animate
    animate();
}

function setupLights() {
    // Ambient light
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambient);

    // Directional light (sun)
    const directional = new THREE.DirectionalLight(0xffffff, 0.8);
    directional.position.set(30, 50, 30);
    directional.castShadow = true;
    directional.shadow.mapSize.width = 2048;
    directional.shadow.mapSize.height = 2048;
    directional.shadow.camera.near = 0.5;
    directional.shadow.camera.far = 200;
    directional.shadow.camera.left = -50;
    directional.shadow.camera.right = 50;
    directional.shadow.camera.top = 50;
    directional.shadow.camera.bottom = -50;
    scene.add(directional);

    // Hemisphere light for better ambient
    const hemisphere = new THREE.HemisphereLight(0x87CEEB, 0x3d3d3d, 0.4);
    scene.add(hemisphere);
}

function setupGrid() {
    // Grid helper
    gridHelper = new THREE.GridHelper(GRID_SIZE, GRID_SIZE, 0x444444, 0x333333);
    gridHelper.position.y = 0.01;
    scene.add(gridHelper);

    // Ground plane for raycasting
    const groundGeometry = new THREE.PlaneGeometry(GRID_SIZE, GRID_SIZE);
    const groundMaterial = new THREE.MeshStandardMaterial({
        color: 0x2a2a4a,
        transparent: true,
        opacity: 0.8,
    });
    groundPlane = new THREE.Mesh(groundGeometry, groundMaterial);
    groundPlane.rotation.x = -Math.PI / 2;
    groundPlane.position.y = 0;
    groundPlane.receiveShadow = true;
    groundPlane.name = 'ground';
    scene.add(groundPlane);
}

function setupRollOverMesh() {
    const geometry = new THREE.BoxGeometry(VOXEL_SIZE, VOXEL_SIZE, VOXEL_SIZE);
    const material = new THREE.MeshBasicMaterial({
        color: selectedColor,
        opacity: 0.5,
        transparent: true,
    });
    rollOverMesh = new THREE.Mesh(geometry, material);
    rollOverMesh.visible = false;
    scene.add(rollOverMesh);
}

function setupEventListeners() {
    const container = document.getElementById('canvasContainer');

    container.addEventListener('pointermove', onPointerMove, false);
    container.addEventListener('pointerdown', onPointerDown, false);
    container.addEventListener('pointerup', onPointerUp, false);
    container.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('resize', onWindowResize, false);
    window.addEventListener('keydown', onKeyDown, false);
    window.addEventListener('keyup', onKeyUp, false);
}

function setupUI() {
    // Color palette
    const palette = document.getElementById('colorPalette');
    BLOCK_COLORS.forEach((block, index) => {
        const swatch = document.createElement('div');
        swatch.className = 'color-swatch' + (index === 0 ? ' active' : '');
        swatch.style.backgroundColor = '#' + block.color.toString(16).padStart(6, '0');
        swatch.title = block.name;
        swatch.addEventListener('click', () => {
            document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
            swatch.classList.add('active');
            selectedColor = block.color;
            rollOverMesh.material.color.setHex(selectedColor);
        });
        palette.appendChild(swatch);
    });

    // Buttons
    document.getElementById('saveBtn').addEventListener('click', saveProject);
    document.getElementById('loadBtn').addEventListener('click', showLoadModal);
    document.getElementById('newBtn').addEventListener('click', newProject);
    document.getElementById('closeModalBtn').addEventListener('click', hideLoadModal);
}

// ========================================
// Event Handlers
// ========================================

function onPointerMove(event) {
    const container = document.getElementById('canvasContainer');
    const rect = container.getBoundingClientRect();

    mouse.x = ((event.clientX - rect.left) / container.clientWidth) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / container.clientHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);

    // Get all objects to intersect with
    const objects = [groundPlane, ...Array.from(voxels.values())];
    const intersects = raycaster.intersectObjects(objects);

    if (intersects.length > 0) {
        const intersect = intersects[0];
        const position = getVoxelPosition(intersect);

        rollOverMesh.position.copy(position);
        rollOverMesh.visible = true;
    } else {
        rollOverMesh.visible = false;
    }
}

function onPointerDown(event) {
    // Record position and time for click detection
    pointerDownPos = { x: event.clientX, y: event.clientY };
    pointerDownTime = Date.now();
}

function onPointerUp(event) {
    // Check if this was a click (not a drag)
    const dx = Math.abs(event.clientX - pointerDownPos.x);
    const dy = Math.abs(event.clientY - pointerDownPos.y);
    const dt = Date.now() - pointerDownTime;

    if (dx > CLICK_THRESHOLD || dy > CLICK_THRESHOLD || dt > CLICK_TIME_THRESHOLD) {
        return; // This was a drag, not a click
    }

    // This was a click - handle block placement/deletion
    const container = document.getElementById('canvasContainer');
    const rect = container.getBoundingClientRect();

    mouse.x = ((event.clientX - rect.left) / container.clientWidth) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / container.clientHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);

    const objects = [groundPlane, ...Array.from(voxels.values())];
    const intersects = raycaster.intersectObjects(objects);

    if (intersects.length > 0) {
        const intersect = intersects[0];

        if (isShiftDown) {
            // Shift+click: Delete
            if (intersect.object.name !== 'ground') {
                removeVoxel(intersect.object);
            }
        } else if (event.button === 0) {
            // Left click: Add
            const position = getVoxelPosition(intersect);
            addVoxel(position);
        }
    }
}

function onKeyDown(event) {
    if (event.key === 'Shift') {
        isShiftDown = true;
    }

    // Keyboard block placement/deletion at rollover position
    if (rollOverMesh.visible) {
        if (event.key === 'e' || event.key === 'E') {
            // E key: Add block at cursor position
            addVoxel(rollOverMesh.position.clone());
        } else if (event.key === 'x' || event.key === 'X') {
            // X key: Delete block at cursor position
            const key = `${rollOverMesh.position.x},${rollOverMesh.position.y},${rollOverMesh.position.z}`;
            const voxel = voxels.get(key);
            if (voxel) {
                removeVoxel(voxel);
            }
        }
    }

    // Camera keyboard controls (WASD + QR for zoom)
    const spherical = new THREE.Spherical();
    spherical.setFromVector3(camera.position.clone().sub(controls.target));

    switch (event.key) {
        case 'w':
        case 'W':
        case 'ArrowUp':
            // Rotate up (decrease polar angle)
            spherical.phi = Math.max(0.1, spherical.phi - CAMERA_ROTATE_SPEED);
            break;
        case 's':
        case 'S':
        case 'ArrowDown':
            // Rotate down (increase polar angle)
            spherical.phi = Math.min(Math.PI / 2 - 0.1, spherical.phi + CAMERA_ROTATE_SPEED);
            break;
        case 'a':
        case 'A':
        case 'ArrowLeft':
            // Rotate left (increase azimuth)
            spherical.theta += CAMERA_ROTATE_SPEED;
            break;
        case 'd':
        case 'D':
        case 'ArrowRight':
            // Rotate right (decrease azimuth)
            spherical.theta -= CAMERA_ROTATE_SPEED;
            break;
        case 'q':
        case 'Q':
            // Zoom in
            spherical.radius = Math.max(controls.minDistance, spherical.radius - CAMERA_ZOOM_SPEED);
            break;
        case 'r':
        case 'R':
            // Zoom out
            spherical.radius = Math.min(controls.maxDistance, spherical.radius + CAMERA_ZOOM_SPEED);
            break;
        default:
            return; // Don't update camera for other keys
    }

    // Apply new camera position
    const newPosition = new THREE.Vector3();
    newPosition.setFromSpherical(spherical).add(controls.target);
    camera.position.copy(newPosition);
    camera.lookAt(controls.target);
}

function onKeyUp(event) {
    if (event.key === 'Shift') {
        isShiftDown = false;
    }
}

function onWindowResize() {
    const container = document.getElementById('canvasContainer');
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
}

// ========================================
// Voxel Management
// ========================================

function getVoxelPosition(intersect) {
    const position = new THREE.Vector3();
    position.copy(intersect.point).add(intersect.face.normal.multiplyScalar(0.5));

    // Snap to grid
    position.x = Math.floor(position.x) + 0.5;
    position.y = Math.floor(position.y) + 0.5;
    position.z = Math.floor(position.z) + 0.5;

    // Ensure minimum Y position
    if (position.y < 0.5) position.y = 0.5;

    // Clamp to grid bounds
    const halfGrid = GRID_SIZE / 2;
    position.x = Math.max(-halfGrid + 0.5, Math.min(halfGrid - 0.5, position.x));
    position.z = Math.max(-halfGrid + 0.5, Math.min(halfGrid - 0.5, position.z));

    return position;
}

function addVoxel(position) {
    const key = `${position.x},${position.y},${position.z}`;

    // Don't add if already exists
    if (voxels.has(key)) return;

    const geometry = new THREE.BoxGeometry(VOXEL_SIZE, VOXEL_SIZE, VOXEL_SIZE);
    const material = new THREE.MeshStandardMaterial({
        color: selectedColor,
        roughness: 0.7,
        metalness: 0.1,
    });

    const voxel = new THREE.Mesh(geometry, material);
    voxel.position.copy(position);
    voxel.castShadow = true;
    voxel.receiveShadow = true;
    voxel.userData = { color: selectedColor };

    scene.add(voxel);
    voxels.set(key, voxel);

    updateBlockCount();
}

function removeVoxel(mesh) {
    const key = `${mesh.position.x},${mesh.position.y},${mesh.position.z}`;

    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
    voxels.delete(key);

    updateBlockCount();
}

function clearAllVoxels() {
    voxels.forEach((mesh) => {
        scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
    });
    voxels.clear();
    updateBlockCount();
}

function updateBlockCount() {
    document.getElementById('blockCount').textContent = `ブロック数: ${voxels.size}`;
}

// ========================================
// Project Management
// ========================================

function saveProject() {
    const name = document.getElementById('projectName').value.trim() || '無題';

    const projectData = {
        name: name,
        date: new Date().toISOString(),
        voxels: []
    };

    voxels.forEach((mesh, key) => {
        projectData.voxels.push({
            position: [mesh.position.x, mesh.position.y, mesh.position.z],
            color: mesh.userData.color
        });
    });

    // Save to localStorage
    const projects = JSON.parse(localStorage.getItem('minecraft_ideas') || '{}');
    projects[name] = projectData;
    localStorage.setItem('minecraft_ideas', JSON.stringify(projects));

    showToast(`「${name}」を保存しました`);
}

function loadProject(name) {
    const projects = JSON.parse(localStorage.getItem('minecraft_ideas') || '{}');
    const project = projects[name];

    if (!project) return;

    clearAllVoxels();

    document.getElementById('projectName').value = project.name;

    project.voxels.forEach(v => {
        const position = new THREE.Vector3(v.position[0], v.position[1], v.position[2]);
        selectedColor = v.color;
        addVoxel(position);
    });

    // Reset selected color to first
    selectedColor = BLOCK_COLORS[0].color;

    hideLoadModal();
    showToast(`「${name}」を読み込みました`);
}

function deleteProject(name) {
    if (!confirm(`「${name}」を削除しますか？`)) return;

    const projects = JSON.parse(localStorage.getItem('minecraft_ideas') || '{}');
    delete projects[name];
    localStorage.setItem('minecraft_ideas', JSON.stringify(projects));

    updateProjectList();
    showToast(`「${name}」を削除しました`);
}

function newProject() {
    if (voxels.size > 0 && !confirm('現在の作品を破棄しますか？')) return;

    clearAllVoxels();
    document.getElementById('projectName').value = '新規プロジェクト';
    showToast('新規プロジェクトを作成しました');
}

function showLoadModal() {
    updateProjectList();
    document.getElementById('loadModal').classList.remove('hidden');
}

function hideLoadModal() {
    document.getElementById('loadModal').classList.add('hidden');
}

function updateProjectList() {
    const list = document.getElementById('projectList');
    const projects = JSON.parse(localStorage.getItem('minecraft_ideas') || '{}');

    list.innerHTML = '';

    const projectNames = Object.keys(projects);

    if (projectNames.length === 0) {
        list.innerHTML = '<div class="empty-state"><p>保存されたプロジェクトがありません</p></div>';
        return;
    }

    projectNames.sort((a, b) => {
        return new Date(projects[b].date) - new Date(projects[a].date);
    });

    projectNames.forEach(name => {
        const project = projects[name];
        const item = document.createElement('li');
        item.className = 'project-item';

        const date = new Date(project.date).toLocaleDateString('ja-JP');

        item.innerHTML = `
            <div>
                <div class="name">${project.name}</div>
                <div class="date">${date} - ${project.voxels.length}ブロック</div>
            </div>
            <button class="delete-btn" title="削除">🗑️</button>
        `;

        item.querySelector('.name').addEventListener('click', () => loadProject(name));
        item.querySelector('.delete-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            deleteProject(name);
        });

        list.appendChild(item);
    });
}

// ========================================
// Toast Notification
// ========================================

function showToast(message) {
    // Remove existing toast
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    toast.style.cssText = `
        position: fixed;
        bottom: 20px;
        left: 50%;
        transform: translateX(-50%);
        background: linear-gradient(135deg, #e94560, #ff6b6b);
        color: white;
        padding: 12px 24px;
        border-radius: 8px;
        font-weight: 500;
        z-index: 2000;
        animation: toastIn 0.3s ease, toastOut 0.3s ease 2s forwards;
    `;

    // Add animation keyframes if not exists
    if (!document.getElementById('toast-styles')) {
        const style = document.createElement('style');
        style.id = 'toast-styles';
        style.textContent = `
            @keyframes toastIn {
                from { opacity: 0; transform: translateX(-50%) translateY(20px); }
                to { opacity: 1; transform: translateX(-50%) translateY(0); }
            }
            @keyframes toastOut {
                from { opacity: 1; transform: translateX(-50%) translateY(0); }
                to { opacity: 0; transform: translateX(-50%) translateY(-20px); }
            }
        `;
        document.head.appendChild(style);
    }

    document.body.appendChild(toast);

    setTimeout(() => toast.remove(), 2500);
}

// ========================================
// Animation Loop
// ========================================

function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
}

// ========================================
// Start Application
// ========================================

init();
