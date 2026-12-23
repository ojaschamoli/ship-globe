import engine from './engine.js'; import block from './block.js'; import crankshaft from './crankshaft.js'; import piston from './piston.js';
import combustion from './combustion.js'; import cylinderhead from './cylinderhead.js'; import camshaft from './camshaft.js';
import fuelfilter from './fuelfilter.js'; import fuelpump from './fuelpump.js'; import injector from './injector.js'; import governor from './governor.js';
import turbocharger from './turbocharger.js'; import aircooler from './aircooler.js';
import lubepump from './lubepump.js'; import lubefilter from './lubefilter.js'; import platecooler from './platecooler.js';
import waterpump from './waterpump.js'; import thermostat from './thermostat.js';
import airstarter from './airstarter.js'; import control from './control.js'; import alternator from './alternator.js';

export const groups = [
  { id: 'whole', name: 'Whole engine', modules: [engine] },
  { id: 'structure', name: 'Structure and running gear', modules: [block, crankshaft, piston] },
  { id: 'cylinder', name: 'Cylinder and valve gear', modules: [combustion, cylinderhead, camshaft] },
  { id: 'fuel', name: 'Fuel and speed', modules: [fuelfilter, fuelpump, injector, governor] },
  { id: 'air', name: 'Air and exhaust', modules: [turbocharger, aircooler] },
  { id: 'lube', name: 'Lubricating oil', modules: [lubepump, lubefilter, platecooler] },
  { id: 'water', name: 'Cooling water', modules: [waterpump, thermostat] },
  { id: 'control', name: 'Starting, safety and power', modules: [airstarter, control, alternator] },
];
export const modules = groups.flatMap(g => g.modules);
export const byId = new Map(modules.map(m => [m.id, m]));
