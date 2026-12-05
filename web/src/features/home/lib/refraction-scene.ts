/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import {
  ACESFilmicToneMapping,
  DirectionalLight,
  DoubleSide,
  EquirectangularReflectionMapping,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Vector2,
  WebGLRenderer,
} from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

import { createRefractionLens } from './refraction-lens'
import {
  cameraDepth,
  fieldOfView,
  framePoint,
  makeRefractionComposition,
  sculptStrand,
} from './refraction-sculpture'

export function mountRefraction(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) return
  const renderer = new WebGLRenderer({ canvas, context })
  // Three clears its transmission pass to white when the renderer's clear alpha is below one.
  // Keep the optical background black; the lens composites it onto the site's background.
  renderer.setClearColor(0, 1)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.transmissionResolutionScale = 1
  const scene = new Scene()
  const camera = new PerspectiveCamera(fieldOfView, 1, 0.1, 30)
  camera.position.z = cameraDepth
  const lens = createRefractionLens(renderer, camera)
  const glass = new MeshPhysicalMaterial({
    color: 0xdce7f0,
    roughness: 0.085,
    metalness: 0.12,
    transmission: 0.91,
    thickness: 0.62,
    ior: 1.49,
    dispersion: 0.035,
    attenuationColor: 0xaec5d5,
    attenuationDistance: 2.4,
    clearcoat: 0.48,
    clearcoatRoughness: 0.085,
    side: DoubleSide,
  })
  scene.environmentRotation.set(0.12, -0.72, -0.15)
  scene.environmentIntensity = 1.85
  const keyLight = new DirectionalLight(0xf0f6ff, 1.1)
  keyLight.position.set(-3, 4, 2)
  scene.add(keyLight)
  const sculpture = new Group()
  scene.add(sculpture)
  const composition = makeRefractionComposition()
  const sphere = new SphereGeometry(1, 36, 28)
  const strands = composition.strands.map(() => new Mesh(undefined, glass))
  const drops = composition.drops.map(() => new Mesh(sphere, glass))
  sculpture.add(...strands, ...drops)
  const diffuser = new InstancedMesh(
    new SphereGeometry(1, 6, 4),
    new MeshBasicMaterial({ color: 0x697380 }),
    composition.lights.length
  )
  sculpture.add(diffuser)
  const bubbles = new InstancedMesh(
    diffuser.geometry,
    new MeshStandardMaterial({
      color: 0xa6b4c1,
      metalness: 0.78,
      roughness: 0.17,
    }),
    composition.inclusions.length
  )
  strands[0].add(bubbles)

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let displayDensity = matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
  const pointer = new Vector2()
  const gaze = new Vector2()
  const events = new AbortController()
  const options = { signal: events.signal, passive: true }
  let frame = 0
  let lastTime = 0
  let elapsed = 0
  let visible = true
  let lost = false
  // Studio Small 03 by Greg Zaal (Poly Haven, CC0), graded for the glass lighting rig.
  const probe = new HDRLoader().load(
    new URL('../../../assets/home/refraction-studio.hdr', import.meta.url).href,
    (texture) => {
      if (events.signal.aborted) return
      texture.mapping = EquirectangularReflectionMapping
      scene.environment = texture
      canvas.dataset.lit = 'true'
      requestFrame()
    }
  )

  function requestFrame() {
    if (!frame && visible && !lost && !document.hidden) {
      frame = requestAnimationFrame(paint)
    }
  }
  function paint(now: number) {
    frame = 0
    if (
      !reduced.matches &&
      gaze.distanceToSquared(pointer) < 0.0001 &&
      now - lastTime < 31
    ) {
      requestFrame()
      return
    }
    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.06) : 0
    lastTime = now
    if (!reduced.matches) elapsed += dt
    gaze.lerp(pointer, 1 - Math.exp(-5 * dt))
    sculpture.rotation.y = gaze.x * 0.075 + 0.016 * Math.sin(elapsed * 0.17)
    sculpture.rotation.x = -gaze.y * 0.06 + 0.012 * Math.sin(elapsed * 0.21)
    for (const [i, mesh] of strands.entries()) {
      const { phase } = composition.strands[i]
      mesh.position.y = 0.043 * Math.sin(elapsed * 0.23 + phase)
      mesh.rotation.z = 0.011 * Math.sin(elapsed * 0.17 + phase)
    }
    for (const [i, mesh] of drops.entries()) {
      const drop = composition.drops[i]
      mesh.position.y =
        mesh.userData.restY + 0.065 * Math.sin(elapsed * 0.34 + drop.phase)
      mesh.rotation.z =
        drop.angle + 0.16 * Math.sin(elapsed * 0.27 + drop.phase)
    }
    lens.draw(scene)
    if (!reduced.matches) requestFrame()
  }
  function resize() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    const aspect = width / height
    const density = Math.min(
      window.devicePixelRatio || 1,
      renderer.capabilities.maxTextureSize / Math.max(width, height)
    )
    renderer.setPixelRatio(density)
    renderer.setSize(width, height, false)
    lens.resize(canvas.width, canvas.height, density)
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    const bead = new Object3D()
    for (const [i, light] of composition.lights.entries()) {
      bead.position.copy(framePoint(light, aspect))
      bead.scale.setScalar(light[3])
      bead.updateMatrix()
      diffuser.setMatrixAt(i, bead.matrix)
    }
    diffuser.instanceMatrix.needsUpdate = true
    diffuser.computeBoundingSphere()
    const bulb = composition.strands[0].knots[5]
    const center = framePoint(bulb, aspect, composition.strands[0].pivot)
    for (const [i, bubble] of composition.inclusions.entries()) {
      bead.position.copy(center).addScaledVector(bubble.offset, bulb[3])
      bead.scale.setScalar(bubble.radius * bulb[3])
      bead.updateMatrix()
      bubbles.setMatrixAt(i, bead.matrix)
    }
    bubbles.instanceMatrix.needsUpdate = true
    bubbles.computeBoundingSphere()
    for (const [i, mesh] of strands.entries()) {
      mesh.geometry.dispose()
      const strand = composition.strands[i]
      mesh.geometry = sculptStrand(strand, aspect)
    }
    for (const [i, mesh] of drops.entries()) {
      const drop = composition.drops[i]
      mesh.position.copy(framePoint(drop.point, aspect))
      mesh.userData.restY = mesh.position.y
      const r = drop.point[3] * Math.min(1, 0.52 + 0.4 * aspect)
      mesh.scale.set(r * drop.stretch, r, r * 0.9)
      mesh.rotation.x = drop.phase
    }
    requestFrame()
  }
  function resume() {
    cancelAnimationFrame(frame)
    frame = lastTime = 0
    if (reduced.matches) {
      gaze.set(0, 0)
      pointer.set(0, 0)
    }
    requestFrame()
  }
  const size = new ResizeObserver(resize)
  size.observe(canvas)
  function densityChanged() {
    displayDensity = matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
    displayDensity.addEventListener('change', densityChanged, {
      ...options,
      once: true,
    })
    resize()
  }
  displayDensity.addEventListener('change', densityChanged, {
    ...options,
    once: true,
  })
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    resume()
  })
  viewport.observe(canvas)
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!event.isPrimary || reduced.matches) return
      pointer.set(
        (event.offsetX / canvas.clientWidth) * 2 - 1,
        (event.offsetY / canvas.clientHeight) * 2 - 1
      )
    },
    options
  )
  canvas.addEventListener('pointerleave', () => pointer.set(0, 0), options)
  canvas.addEventListener('pointercancel', () => pointer.set(0, 0), options)
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault()
      lost = true
      resume()
    },
    { signal: events.signal }
  )
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      lost = false
      resume()
    },
    options
  )
  reduced.addEventListener('change', resume, options)
  document.addEventListener('visibilitychange', resume, options)
  return () => {
    cancelAnimationFrame(frame)
    events.abort()
    size.disconnect()
    viewport.disconnect()
    for (const mesh of strands) mesh.geometry.dispose()
    sphere.dispose()
    diffuser.dispose()
    diffuser.geometry.dispose()
    diffuser.material.dispose()
    bubbles.dispose()
    bubbles.material.dispose()
    probe.dispose()
    lens.dispose()
    glass.dispose()
    renderer.dispose()
    delete canvas.dataset.lit
  }
}
