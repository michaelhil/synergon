// The first look (2026-12-03): one small program that draws the whole room on a first visit, while the materials' own programs are built
// behind it (shader-queue.ts). Those take seconds on a machine that has never seen them, and the first picture used to wait for them.
//
// It is lit by the same lights through the same chunks (light-chunks.ts: the key, the sky, the light table and all their shadows), each
// of them evenly diffuse: no highlights, no exact integrals, no table look-ups. The studio environment is eighteen numbers. Lines (the
// grid, the door's swing, the floor's edge, measurements) and the holes of the live screens are drawn flat by the same program, so that
// nothing of the room is missing. Numbers: runtime-lighting.toml [first_look].
//
// Two materials for everything, opaque and glass: what is each object's own is taken from its material just before it is drawn.
import * as THREE from "three";
import { LIGHTING } from "./room-lighting-params.ts";

const F = LIGHTING.first_look, A = LIGHTING.area, n = (x: number) => x.toFixed(4), list = (a: number[]) => `float[ 9 ]( ${a.map(n).join(", ")} )`;
const VERTEX = /* glsl */ `
varying vec3 vViewPosition; varying vec3 vNormal; varying vec2 vUvF;
#include <common>
#include <shadowmap_pars_vertex>
void main() {
	vUvF = uv;
	#include <beginnormal_vertex>
	#include <defaultnormal_vertex>
	vNormal = normalize( transformedNormal );
	#include <begin_vertex>
	#include <project_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
}`;
export const FIRST_FRAGMENT = /* glsl */ `
varying vec3 vViewPosition; varying vec3 vNormal; varying vec2 vUvF;
uniform vec3 uColor, uEmissive; uniform float uMetal, uRough, uFlat, uOpacity, uEnvironment; uniform sampler2D uMap, uGlow;
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
vec3 firstLight = vec3( 0.0 );
struct FirstMaterial { float none; };
void RE_First( const in IncidentLight l, const in vec3 p, const in vec3 normal, const in vec3 v, const in vec3 c, const in FirstMaterial m, inout ReflectedLight r ) { firstLight += saturate( dot( normal, l.direction ) ) * l.color; }
/** An area light as the far field (light-chunks.ts) of its four quarters, at every distance (as one, the wall display's light was missing
 *  on the floor before it); its own sheet and housing are left out as there. */
void RE_FirstArea( const in RectAreaLight a, const in vec3 p, const in vec3 normal, const in vec3 v, const in vec3 c, const in FirstMaterial m, inout ReflectedLight r ) {
	vec3 face = cross( - 2.0 * a.halfWidth, 2.0 * a.halfHeight ), to = a.position - p; if ( dot( face, - to ) < 0.0 ) return;
	if ( dot( face, - to ) < ${n(A.own_depth)} * length( face ) && abs( dot( to, a.halfWidth ) ) < dot( a.halfWidth, a.halfWidth ) + ${n(A.own_margin)} * length( a.halfWidth )
		&& abs( dot( to, a.halfHeight ) ) < dot( a.halfHeight, a.halfHeight ) + ${n(A.own_margin)} * length( a.halfHeight ) ) return;
	float g2 = dot( a.halfWidth, a.halfWidth ) + dot( a.halfHeight, a.halfHeight );
	for ( int i = 0; i < 4; i ++ ) {
		vec3 q = to + ( i < 2 ? 0.5 : - 0.5 ) * a.halfWidth + ( i % 2 == 0 ? 0.5 : - 0.5 ) * a.halfHeight; float d2 = dot( q, q ); vec3 l = q / sqrt( d2 );
		firstLight += saturate( dot( normal, l ) ) * a.color * ( 0.25 * dot( face, - l ) / ( d2 + g2 / 6.0 ) );
	}
}
#define RE_Direct RE_First
#define RE_Direct_RectArea RE_FirstArea
float firstSky( const float c[ 9 ], const in vec3 d ) {
	return max( 0.0, 0.282095 * c[ 0 ] + 0.488603 * ( c[ 1 ] * d.y + c[ 2 ] * d.z + c[ 3 ] * d.x ) + 1.092548 * ( c[ 4 ] * d.x * d.y + c[ 5 ] * d.y * d.z + c[ 7 ] * d.x * d.z ) + 0.315392 * c[ 6 ] * ( 3.0 * d.z * d.z - 1.0 ) + 0.546274 * c[ 8 ] * ( d.x * d.x - d.y * d.y ) );
}
void main() {
	vec4 map = texture2D( uMap, vUvF );
	if ( uFlat > 0.5 ) gl_FragColor = vec4( uColor * map.rgb, uOpacity * map.a );
	else {
		vec3 normal = normalize( vNormal ); if ( ! gl_FrontFacing ) normal = - normal;
		FirstMaterial material; ReflectedLight reflectedLight;
		#include <lights_fragment_begin>
		firstLight += ambientLightColor;
		#if NUM_HEMI_LIGHTS > 0
		firstLight += getHemisphereLightIrradiance( hemisphereLights[ 0 ], normal );
		#endif
		const float IRRADIANCE[ 9 ] = ${list(F.env_irradiance)}, REFLECTION[ 9 ] = ${list(F.env_reflection)};
		firstLight += uEnvironment * PI * firstSky( IRRADIANCE, transformNormalByInverseViewMatrix( normal, viewMatrix ) );
		vec3 albedo = uColor * map.rgb, f0 = mix( vec3( 0.04 ), albedo, uMetal ), even = firstLight * RECIPROCAL_PI;
		float sky = uEnvironment * mix( ${n(F.reflection[0])}, ${n(F.reflection[1])}, uRough ) * firstSky( REFLECTION, transformNormalByInverseViewMatrix( reflect( - geometryViewDir, normal ), viewMatrix ) );
		gl_FragColor = vec4( albedo * ( 1.0 - uMetal ) * ( 1.0 - f0 ) * even + f0 * ( sky + ${n(F.highlight)} * mix( uRough, 1.0, uMetal ) * even ) + uEmissive * texture2D( uGlow, vUvF ).rgb, uOpacity );
	}
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;
const WHITE = (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; })();

/** A material of the room the first look can stand in for. */
export const stands = (m: THREE.Material | THREE.Material[]): m is THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | THREE.LineBasicMaterial =>
  !Array.isArray(m) && !!((m as THREE.MeshStandardMaterial).isMeshStandardMaterial || (m as THREE.MeshBasicMaterial).isMeshBasicMaterial || (m as THREE.LineBasicMaterial).isLineBasicMaterial);

export class FirstLook {
  /** What each object drawn in the first look is made of (set while a frame is drawn). */
  readonly own = new Map<THREE.Object3D, THREE.Material>();
  private readonly environment = { value: 1 };
  private readonly solid = this.make(false);
  private readonly glass = this.make(true);
  constructor(private scene: THREE.Scene) {}
  private make(glass: boolean) {
    const m = new THREE.ShaderMaterial({ name: "first-look", lights: true, vertexShader: VERTEX, fragmentShader: FIRST_FRAGMENT, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      uColor: { value: new THREE.Color() }, uEmissive: { value: new THREE.Color() }, uMetal: { value: 0 }, uRough: { value: 1 }, uFlat: { value: 0 }, uOpacity: { value: 1 }, uMap: { value: WHITE }, uGlow: { value: WHITE } } });
    m.uniforms.uEnvironment = this.environment;
    // one program for both: an opaque material without blending is not told from glass, and glass is drawn in one pass
    m.side = THREE.DoubleSide; m.shadowSide = THREE.BackSide; m.forceSinglePass = true; m.transparent = glass; m.depthWrite = !glass; m.blending = glass ? THREE.NormalBlending : THREE.NoBlending;
    const u = m.uniforms;
    m.onBeforeRender = (_r, _s, _c, _g, object) => {
      const own = this.own.get(object) as any; if (!own) return;
      const lit = !!own.isMeshStandardMaterial;
      u.uFlat!.value = lit ? 0 : 1; u.uColor!.value.copy(own.color); u.uOpacity!.value = own.transparent || !lit ? own.opacity : 1; u.uMap!.value = own.map ?? WHITE;
      if (lit) { u.uEmissive!.value.copy(own.emissive).multiplyScalar(own.emissiveIntensity); u.uGlow!.value = own.emissiveMap ?? WHITE; u.uMetal!.value = own.metalness; u.uRough!.value = own.roughness; }
      this.environment.value = this.scene.environmentIntensity; m.uniformsNeedUpdate = true;
    };
    return m;
  }
  /** The material that stands in for this one. */
  standIn(m: THREE.Material): THREE.Material { return m.transparent ? this.glass : this.solid; }
  /** An object with nothing of its own, to build the program with before anything has arrived. */
  probe(): THREE.Mesh { const p = new THREE.Mesh(new THREE.BoxGeometry(.01, .01, .01), this.solid); p.receiveShadow = true; return p; }
  dispose() { this.solid.dispose(); this.glass.dispose(); }
}
