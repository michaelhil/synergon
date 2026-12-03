// Changes to three's lighting shader chunks that hold for every material of the page (the room, the assets, the people), the
// same picture whether the view is still or moving. Applied once, before any material that uses them is compiled: the room's
// assets call it when their first area light is made (room-assets-renderer.ts), the person's shaders when they are built
// (person/shaders.ts: it copies lights_fragment_begin), the skin reads lights_physical_pars_fragment when it compiles.
// Numbers: runtime-lighting.toml [area].
import * as THREE from "three";
import { LIGHTING } from "./room-lighting-params.ts";

const C = THREE.ShaderChunk as Record<string, string>;
const MARK = "synergon: behind the light", OWN = "synergon: its own housing";
const f = (x: number) => x.toFixed(4);

/** Before an area light's LTC integrals: nothing behind its plane (three bails out there too, but after its table look-ups);
 *  beyond far_field times its diagonal the light is a small sphere of the same power, shaded by the material's own direct-light
 *  model (diffuse, specular, clear coat, sheen; the skin's wrapped diffuse): its irradiance L A cos(e) cos(r) / (pi s^2) with
 *  s^2 = d^2 + diag^2 / 6, the far-field form factor with the distance softened so that it meets the exact integral of a
 *  rectangle seen square-on within 1 % from one diagonal out (d^2 alone is 7 % high at 1.5 diagonals); its highlight widened
 *  by the light's apparent size (alpha + r / d: as Karis 2013, but wide enough that the highlight's peak on a glossy surface
 *  does not exceed the light's own brightness; with r / 2d a screen's reflection on another screen's glass was four times too
 *  bright and washed its picture out). One BRDF evaluation instead of two or three LTC integrals. Between far_blend and
 *  far_field diagonals the sphere fades in over the integrals (a hard switch drew an arc where the two differ, down the back
 *  of the stations' monitors under the wall display); a separate block, so that the far and near paths compile as before
 *  (with one shared block the people cost 10 % more on the GPU). Nor does a light reach its own screen and housing: a point
 *  less than own_depth in front of its plane and inside its rectangle grown by own_margin. A curved screen's flat light
 *  stands at the middle of the curve's depth, so the curve's edges, and the housing's back behind them, were in front of
 *  it: the screen lit its own back panel in two bright strips of its picture's colour (the owner, 2026-11-29, in Safari; in
 *  every browser since the screens had lights). `synA` is the light's normal on its lit side with its area as length. */
const AREA_HEAD = `vec3 synA = cross( rectCoords[ 1 ] - rectCoords[ 0 ], rectCoords[ 3 ] - rectCoords[ 0 ] ), synToL = lightPos - position;
		if ( dot( synA, position - rectCoords[ 0 ] ) < 0.0 ) return; // ${MARK}
		float synD2 = dot( synToL, synToL ), synDiag2 = 4.0 * ( dot( halfWidth, halfWidth ) + dot( halfHeight, halfHeight ) );
		if ( synD2 > ${f(LIGHTING.area.far_field ** 2)} * synDiag2 ) { // synergon: far field
			float synS2 = synD2 + synDiag2 / 6.0, synD = sqrt( synD2 ), synSize = 0.5 * sqrt( synDiag2 ) / synD;
			IncidentLight synI; synI.direction = synToL / synD; synI.visible = true;
			synI.color = lightColor * ( max( dot( synA, - synI.direction ), 0.0 ) / synS2 );
			PhysicalMaterial synM = material;
			synM.roughness = sqrt( min( 1.0, pow2( material.roughness ) + synSize ) );
			#ifdef USE_CLEARCOAT
			synM.clearcoatRoughness = sqrt( min( 1.0, pow2( material.clearcoatRoughness ) + synSize ) );
			#endif
			RE_Direct_Physical( synI, geometryPosition, normal, geometryViewDir, geometryClearcoatNormal, synM, reflectedLight );
			return;
		}
		if ( synD2 > ${f(LIGHTING.area.far_blend ** 2)} * synDiag2 ) { // synergon: the far field fades in
			float synFar = smoothstep( ${f(LIGHTING.area.far_blend ** 2)}, ${f(LIGHTING.area.far_field ** 2)}, synD2 / synDiag2 );
			float synS2 = synD2 + synDiag2 / 6.0, synD = sqrt( synD2 ), synSize = 0.5 * sqrt( synDiag2 ) / synD;
			IncidentLight synI; synI.direction = synToL / synD; synI.visible = true;
			synI.color = synFar * lightColor * ( max( dot( synA, - synI.direction ), 0.0 ) / synS2 );
			PhysicalMaterial synM = material;
			synM.roughness = sqrt( min( 1.0, pow2( material.roughness ) + synSize ) );
			#ifdef USE_CLEARCOAT
			synM.clearcoatRoughness = sqrt( min( 1.0, pow2( material.clearcoatRoughness ) + synSize ) );
			#endif
			RE_Direct_Physical( synI, geometryPosition, normal, geometryViewDir, geometryClearcoatNormal, synM, reflectedLight );
			lightColor *= 1.0 - synFar;
		}
		// in the near field only: its own sheet and housing are well within one diagonal of it
		if ( dot( synA, - synToL ) < ${f(LIGHTING.area.own_depth)} * length( synA ) && abs( dot( synToL, halfWidth ) ) < dot( halfWidth, halfWidth ) + ${f(LIGHTING.area.own_margin)} * length( halfWidth )
			&& abs( dot( synToL, halfHeight ) ) < dot( halfHeight, halfHeight ) + ${f(LIGHTING.area.own_margin)} * length( halfHeight ) ) return; // ${OWN}
		`;
/** RE_Direct_Physical is defined after the area light's function: declared ahead so the far field can call it. */
const AREA_FN = "void RE_Direct_RectArea_Physical(";
const PROTO = "void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight );\n\t";
const UV = "vec2 uv = LTC_Uv( normal, viewDir, roughness );";
// the built three.module.js has the chunks without their blank lines: match across any white space
const CC = /#ifdef USE_CLEARCOAT(\s*)vec3 Ncc = geometryClearcoatNormal;/;
const CC_END = "clearcoatSpecularDirect += lightColor * fresnelClearcoat * LTC_Evaluate( Ncc, viewDir, position, mInvClearcoat, rectCoords );";
const SPOT = "#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )", POINT = "#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )";
const DIRECT = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";

function must(s: string, find: string, what: string) { if (!s.includes(find)) throw new Error(`light chunks: three.js chunk changed (${what})`); return s; }
/** The first `find` after `from` replaced. */
function after(s: string, from: string, find: string, put: string, what: string) {
  const a = must(s, from, what).indexOf(from), b = s.indexOf(find, a);
  if (b < 0) throw new Error(`light chunks: three.js chunk changed (${what})`);
  return s.slice(0, b) + put + s.slice(b + find.length);
}

export function patchLightChunks() {
  let p = C.lights_physical_pars_fragment;
  if (!p.includes(MARK)) {
    p = must(p, UV, "rect area").replace(UV, AREA_HEAD + UV);
    p = must(p, AREA_FN, "rect area function").replace(AREA_FN, PROTO + AREA_FN);
    must(p, "void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {", "direct light function");
    // the clear coat's own (third) LTC integral only within clearcoat_near diagonals: a screen's glint on a lacquered or oily
    // surface right in front of it; farther away its share is a few per cent of the glow and the coat is left to the other lights
    const at = p.indexOf(UV), cc = CC.exec(p.slice(at));
    if (!cc) throw new Error("light chunks: three.js chunk changed (rect area clear coat)");
    const ci = at + cc.index;
    p = p.slice(0, ci) + `#ifdef USE_CLEARCOAT\n\t\tif ( synD2 < ${f(LIGHTING.area.clearcoat_near ** 2)} * synDiag2 ) {${cc[1]}vec3 Ncc = geometryClearcoatNormal;` + p.slice(ci + cc[0].length);
    p = must(p, CC_END, "rect area clear coat end").replace(CC_END, CC_END + "\n\t\t}");
    C.lights_physical_pars_fragment = p;
  }
  let b = C.lights_fragment_begin;
  if (!b.includes("synergon: lit only")) {
    // a spot or point light whose cone or range does not reach the point adds nothing: its BRDF is not evaluated (three
    // evaluates every light at every point with a zero colour there)
    for (const [from, what] of [[SPOT, "spot"], [POINT, "point"]] as const)
      b = after(b, from, DIRECT, "if ( directLight.visible ) " + DIRECT + " // synergon: lit only", what + " light loop");
    // the ceiling's shadow: see CEILING below
    b = must(b, SPOT, "spot light loop").replace(SPOT, CEILING_SHADOW + SPOT);
    b = after(b, SPOT, "if ( directLight.visible ) " + DIRECT, "#if ( UNROLLED_LOOP_INDEX >= NUM_SPOT_LIGHT_SHADOWS )\n\t\tdirectLight.color *= synCeiling;\n\t\t#endif\n\t\tif ( directLight.visible ) " + DIRECT, "spot light loop (ceiling)");
    b = after(b, SPOT, "#pragma unroll_loop_start", CASTING + "\t#pragma unroll_loop_start", "spot light loop start");
    b = after(b, SPOT, "#pragma unroll_loop_end", "#pragma unroll_loop_end\n\t}", "spot light loop end");
    b = must(b, SUN, "sun light loop").replace(SUN, TABLE_SPOTS + SUN);
    b = after(b, DIR, DIR_BODY, CEILING_SKIP + DIR_BODY, "directional light loop");
    b = after(b, DIR, DIRECT, DIRECT + "\n\t\t#endif", "directional light loop end");
    // the area lights as a real loop: three copies the body once per light (13 in the lighting view), and Direct3D's shader
    // compiler (Windows browsers) took seconds per copy of the inlined LTC integrals; the body indexes no sampler by i
    const AREA = /(#if \( NUM_RECT_AREA_LIGHTS > 0 \) && defined\( RE_Direct_RectArea \)\s*RectAreaLight rectAreaLight;\s*)#pragma unroll_loop_start(\s*for \( int i = 0; i < NUM_RECT_AREA_LIGHTS; i \+\+ \) \{[^}]*\}\s*)#pragma unroll_loop_end/;
    if (!AREA.test(b)) throw new Error("light chunks: three.js chunk changed (rect area loop)");
    b = b.replace(AREA, (_, head, loop) => head + TABLE_RECTS + "// synergon: area lights not unrolled" + loop + "#endif\n");
    C.lights_fragment_begin = b;
  }
  if (!C.lights_pars_begin.includes("SynLights")) { C.lights_pars_begin += TABLE_PARS; tableShadows(); }
}
/** The light table (light-table.ts): the room's lights without a shadow of their own, in one uniform buffer, so that no program
 *  follows from how many there are. The room's programs know it by its two shadowed directional lights, always there (the key and the
 *  ceiling's shadow below); the asset renderer has one and keeps three's own loops. Buffer binding 0, which is what a block has that
 *  nobody binds. Per spot light four vec4: position and range, direction and decay, colour and cone cosine, penumbra cosine; per area
 *  light: position, colour, half width, half height; all in view space. `synUsed`: spot lights, area lights, 1 while the ceiling lights are on. */
const TABLE = "defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2", T = LIGHTING.table, SUN = "#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )";
const TABLE_PARS = `
#if ${TABLE}
layout( std140 ) uniform SynLights { vec4 synUsed; vec4 synSpots[ ${4 * T.spots} ]; vec4 synRects[ ${4 * T.rects} ]; };
#if NUM_SPOT_LIGHTS > 0
SpotLight synSpot( const in int i ) { vec4 a = synSpots[ 4 * i ], b = synSpots[ 4 * i + 1 ], c = synSpots[ 4 * i + 2 ]; return SpotLight( a.xyz, b.xyz, c.xyz, a.w, b.w, c.w, synSpots[ 4 * i + 3 ].x ); }
#endif
#if NUM_RECT_AREA_LIGHTS > 0
RectAreaLight synRect( const in int i ) { return RectAreaLight( synRects[ 4 * i + 1 ].xyz, synRects[ 4 * i ].xyz, synRects[ 4 * i + 2 ].xyz, synRects[ 4 * i + 3 ].xyz ); }
#endif
#endif
`;
/** The lamps with a shadow of their own (three's spot lights here): none lit, none looked at. */
const CASTING = `#if ${TABLE}
	if ( synUsed.w > 0.0 )
	#endif
	{
`;
/** The table's spot lights; the ceiling's shadow falls on all of them. One real loop, as the area lights: one copy of the light model
 *  instead of one a light, and not slower to draw (2026-12-03, GPU ms in the demo at pixel ratio 2 / 1: 26.6 / 15.5, written out
 *  27.1 / 16.2). Every loop has a constant bound and leaves at the number in use: with the number itself as its bound (a loop the
 *  browser cannot prove to end) the same light cost 5 ms more. */
const TABLE_SPOTS = `#if ${TABLE} && NUM_SPOT_LIGHTS > 0 && defined( RE_Direct )
	int synN = int( synUsed.x );
	for ( int i = 0; i < ${T.spots}; i ++ ) {
		if ( i >= synN ) break;
		getSpotLightInfo( synSpot( i ), geometryPosition, directLight ); directLight.color *= synCeiling;
		if ( directLight.visible ) ${DIRECT}
	}
#endif
`;
const TABLE_RECTS = `#if ${TABLE}
	for ( int i = 0; i < ${T.rects}; i ++ ) { if ( i >= int( synUsed.y ) ) break; RE_Direct_RectArea( synRect( i ), geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }
	#else
	`;
/** Where a point lies in the lamps' shadow maps and in the ceiling's, worked out in the fragment where the light is on: as varyings
 *  (three's way) these three vec4 cost every frame 1 to 2 ms, lit or not (2026-12-03). The same sums, so the same shadows: the point and
 *  the vertex normal are interpolated as the varying was. */
function tableShadows() {
  const swap = (chunk: string, list: [RegExp, string][]) => { for (const [a, b] of list) { if (!a.test(C[chunk]!)) throw new Error(`light chunks: three.js chunk changed (${chunk} ${a})`); C[chunk] = C[chunk]!.replace(a, b); } };
  const SPOTS: [RegExp, string] = [/#if NUM_SPOT_LIGHT_COORDS > 0/g, `#if NUM_SPOT_LIGHT_COORDS > 0 && ! ( ${TABLE} )`], KEY: [RegExp, string] = [/varying vec4 vDirectionalShadowCoord\[ NUM_DIR_LIGHT_SHADOWS \];/, `#if ${TABLE}\n\t\tvarying vec4 vDirectionalShadowCoord[ 1 ];\n\t\t#else\n\t\tvarying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];\n\t\t#endif`];
  swap("shadowmap_pars_vertex", [SPOTS, KEY]);
  swap("shadowmap_vertex", [SPOTS, [/(shadowWorldPosition = worldPosition \+ vec4\( shadowWorldNormal \* directionalLightShadows[^;]*;\s*vDirectionalShadowCoord\[ i \][^;]*;)/, `#if !( ${TABLE} && UNROLLED_LOOP_INDEX == 1 )\n\t\t\t$1\n\t\t\t#endif`]]);
  swap("shadowmap_pars_fragment", [SPOTS, KEY]);
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment! + `
#if ${TABLE}
	uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
	#if NUM_SPOT_LIGHT_COORDS > 0
	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
	#endif
	#ifdef FLAT_SHADED
	#define SYN_NORMAL geometryNormal
	#else
	#define SYN_NORMAL vNormal
	#endif
	#define synCoord( m, bias ) ( m * vec4( transpose( mat3( viewMatrix ) ) * ( geometryPosition - viewMatrix[ 3 ].xyz + SYN_NORMAL * bias ), 1.0 ) )
#endif
`;
  swap("lights_fragment_begin", [[/(directLight\.color \*= [^;]*getShadow\( spotShadowMap\[ i \], [^;]*, )vSpotLightCoord\[ i \]( \) : 1\.0;)/, `#if ${TABLE}\n\t\t$1synCoord( spotLightMatrix[ i ], spotLightShadow.shadowNormalBias )$2\n\t\t#else\n\t\t$1vSpotLightCoord[ i ]$2\n\t\t#endif`]]);
}
/** The ceiling's shadow (room-orbit-renderer.ts ceilingShadow): the lighting view's ceiling downlights (and the lamps without a
 *  shadow map of their own: the light table's spot lights) share one shadow map, straight down over the room, carried by a
 *  second shadow-casting directional light of no light of its own. Looked up once per point (three's filter), it shades every
 *  ceiling light; the directional light itself is left out of the light loop. Only when the room has exactly two shadowed
 *  directional lights (the key and this): the asset renderer has one. */
const DIR = "#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )", DIR_BODY = "directionalLight = directionalLights[ i ];";
const CS = LIGHTING.ceiling_shadow;
/** Two looks: any blocker, and only blockers more than `contact` above the point (its depth bias moved that far toward the
 *  light; the bias is -bias_m / range, so the offset is the bias times contact / bias_m). Full strength from the near ones,
 *  far_share from the far ones; surfaces facing up only. Not on the people (LAB_PERSON, person/shaders.ts): at the scale of a
 *  face the straight-down map drew grey spots under the eyes (the lids above the cheeks); they still cast it onto the floor. */
const CEILING_SHADOW = `float synCeiling = 1.0; // synergon: the ceiling's shadow
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2 && ! defined( LAB_PERSON )
	if ( receiveShadow && synUsed.z > 0.0 ) {
		float synUp = smoothstep( ${f(CS.up[0])}, ${f(CS.up[1])}, transformNormalByInverseViewMatrix( geometryNormal, viewMatrix ).y );
		if ( synUp > 0.0 ) {
			DirectionalLightShadow synS = directionalLightShadows[ 1 ];
			vec4 synAt = synCoord( directionalShadowMatrix[ 1 ], synS.shadowNormalBias );
			float synAny = getShadow( directionalShadowMap[ 1 ], synS.shadowMapSize, 1.0, synS.shadowBias, synS.shadowRadius, synAt );
			float synFar = getShadow( directionalShadowMap[ 1 ], synS.shadowMapSize, 1.0, synS.shadowBias * ${f(1 + CS.contact / CS.bias)}, synS.shadowRadius, synAt );
			synCeiling = 1.0 - synUp * synS.shadowIntensity * ( max( synFar - synAny, 0.0 ) + ${f(CS.far_share)} * ( 1.0 - synFar ) );
		}
	}
#endif
`;
const CEILING_SKIP = "#if !( defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2 && UNROLLED_LOOP_INDEX == 1 )\n\t\t";
