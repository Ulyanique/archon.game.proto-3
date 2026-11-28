// Каталог PBR-текстур: каждый ресурс создаётся один раз в своём модуле.
import { concreteAlbedo } from './concrete-albedo';
import { sandAlbedo } from './sand-albedo';
import { metalAlbedo } from './metal-albedo';
import { rustAlbedo } from './rust-albedo';
import { concreteNormal } from './concrete-normal';
import { sandNormal } from './sand-normal';

const albedos = { concrete: concreteAlbedo, sand: sandAlbedo, metal: metalAlbedo, rust: rustAlbedo };
const normals = { concrete: concreteNormal, sand: sandNormal };
export function pbrAlbedo(kind: keyof typeof albedos) { return albedos[kind](); }
export function pbrNormal(kind: keyof typeof normals) { return normals[kind](); }
