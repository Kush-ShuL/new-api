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
  DepthTexture,
  HalfFloatType,
  LinearMipmapLinearFilter,
  NoBlending,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

export function createRefractionLens(
  renderer: WebGLRenderer,
  camera: PerspectiveCamera
) {
  // Mip levels integrate a growing footprint as a surface moves out of focus.
  const target = new WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has('EXT_color_buffer_float')
      ? HalfFloatType
      : UnsignedByteType,
    minFilter: LinearMipmapLinearFilter,
    generateMipmaps: true,
    depthTexture: new DepthTexture(1, 1),
  })
  const material = new ShaderMaterial({
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      image: { value: target.texture },
      depthMap: { value: target.depthTexture },
      pixel: { value: new Vector2() },
      density: { value: 1 },
      clip: { value: new Vector2(camera.near, camera.far) },
    },
    vertexShader: `
      varying vec2 screenUV;
      void main() {
        screenUV = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D image, depthMap;
      uniform vec2 pixel, clip;
      uniform float density;
      varying vec2 screenUV;
      void main() {
        float depth = texture2D(depthMap, screenUV).x;
        float distanceToLens = clip.x * clip.y / (clip.y - depth * (clip.y - clip.x));
        float defocus = abs(distanceToLens - 7.9);
        float blur = depth < .99999 ? smoothstep(1.15, 3.55, defocus) * 3.2 * density : 0.;
        vec4 color = textureLod(image, screenUV, 0.);
        if (blur > .45) {
          float level = max(0., log2(blur * .8));
          vec2 offset = blur * pixel * .38;
          color = .4 * textureLod(image, screenUV, level);
          color += .15 * textureLod(image, screenUV + offset, level);
          color += .15 * textureLod(image, screenUV - offset, level);
          color += .15 * textureLod(image, screenUV + vec2(offset.x, -offset.y), level);
          color += .15 * textureLod(image, screenUV + vec2(-offset.x, offset.y), level);
        }
        vec3 halo = textureLod(image, screenUV, 3.5).rgb;
        color.rgb += .05 * max(halo - .48, 0.);
        float alpha = max(depth < .99999 ? .50 : 0., smoothstep(0., .23, max(color.r, max(color.g, color.b))));
        gl_FragColor = vec4(color.rgb / max(alpha, .001), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= alpha;
      }
    `,
  })
  const quad = new FullScreenQuad(material)
  return {
    resize(width: number, height: number, density: number) {
      target.setSize(width, height)
      material.uniforms.pixel.value.set(1 / width, 1 / height)
      material.uniforms.density.value = density
    },
    draw(scene: Scene) {
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      quad.render(renderer)
    },
    dispose() {
      target.dispose()
      material.dispose()
      quad.dispose()
    },
  }
}
