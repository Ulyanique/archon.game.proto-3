// Публичный фасад совместимости: реализации находятся в render/.
export { shared } from './render/environment/shared';
export { makeSky, skyAt } from './render/environment/sky';
export { buildLandmark } from './render/environment/landmark';
export { Particles } from './render/environment/particles';
export { geo, box } from './render/geometry';
export { mats, makeFoliageSpec } from './render/materials/materials';
export { glowMaterial } from './render/materials/glow';
export { applyDetail, anchorDetailToObject } from './render/materials/detail-shader';
export { detail } from './render/textures/detail';
export { detailColor } from './render/textures/detail-color';
