// Shared map data — used by both the server (rules) and the browser (drawing).
// Coordinates are [longitude, latitude]; project() turns them into SVG pixels.

export const WIDTH = 1188;
export const HEIGHT = 700;
export function project([lon, lat]) {
  return [+((lon + 170) * 3.3).toFixed(1), +((83 - lat) * 5).toFixed(1)];
}

export const CONTINENTS = {
  na: { name: 'North America', bonus: 5 },
  sa: { name: 'South America', bonus: 2 },
  eu: { name: 'Europe', bonus: 5 },
  af: { name: 'Africa', bonus: 3 },
  as: { name: 'Asia', bonus: 7 },
  au: { name: 'Australia', bonus: 2 },
};

// id: [display name, continent, [lon, lat] of the army marker]
const T = {
  alaska: ['Alaska', 'na', [-152, 64]],
  nwt: ['Northwest Territory', 'na', [-112, 64]],
  greenland: ['Greenland', 'na', [-42, 73]],
  alberta: ['Alberta', 'na', [-117, 54]],
  ontario: ['Ontario', 'na', [-90, 50]],
  quebec: ['Quebec', 'na', [-72, 52]],
  western_us: ['Western United States', 'na', [-112, 40]],
  eastern_us: ['Eastern United States', 'na', [-86, 37]],
  central_america: ['Central America', 'na', [-93, 16]],
  venezuela: ['Venezuela', 'sa', [-66, 6]],
  peru: ['Peru', 'sa', [-72, -10]],
  brazil: ['Brazil', 'sa', [-50, -10]],
  argentina: ['Argentina', 'sa', [-65, -35]],
  iceland: ['Iceland', 'eu', [-19, 65]],
  great_britain: ['Great Britain', 'eu', [-2, 53]],
  scandinavia: ['Scandinavia', 'eu', [16, 64]],
  northern_europe: ['Northern Europe', 'eu', [15, 52]],
  western_europe: ['Western Europe', 'eu', [0, 45]],
  southern_europe: ['Southern Europe', 'eu', [17, 42]],
  ukraine: ['Ukraine', 'eu', [38, 54]],
  north_africa: ['North Africa', 'af', [2, 22]],
  egypt: ['Egypt', 'af', [28, 26]],
  east_africa: ['East Africa', 'af', [37, 5]],
  congo: ['Congo', 'af', [20, -3]],
  south_africa: ['South Africa', 'af', [25, -27]],
  madagascar: ['Madagascar', 'af', [47, -19]],
  ural: ['Ural', 'as', [62, 57]],
  siberia: ['Siberia', 'as', [85, 64]],
  yakutsk: ['Yakutsk', 'as', [125, 66]],
  kamchatka: ['Kamchatka', 'as', [155, 63]],
  irkutsk: ['Irkutsk', 'as', [108, 56]],
  mongolia: ['Mongolia', 'as', [105, 46]],
  japan: ['Japan', 'as', [139, 37]],
  afghanistan: ['Afghanistan', 'as', [64, 38]],
  china: ['China', 'as', [108, 32]],
  middle_east: ['Middle East', 'as', [42, 32]],
  india: ['India', 'as', [79, 22]],
  siam: ['Siam', 'as', [101, 15]],
  indonesia: ['Indonesia', 'au', [113, -1]],
  new_guinea: ['New Guinea', 'au', [142, -6]],
  western_australia: ['Western Australia', 'au', [122, -26]],
  eastern_australia: ['Eastern Australia', 'au', [145, -27]],
};

export const TERRITORIES = {};
for (const [id, [name, continent, ll]] of Object.entries(T)) {
  TERRITORIES[id] = { id, name, continent, ll, xy: project(ll) };
}
export const TERRITORY_IDS = Object.keys(TERRITORIES);

const EDGE_LIST = `alaska nwt|alaska alberta|alaska kamchatka|nwt alberta|nwt ontario|nwt greenland
greenland ontario|greenland quebec|greenland iceland|alberta ontario|alberta western_us
ontario western_us|ontario eastern_us|ontario quebec|quebec eastern_us|western_us eastern_us
western_us central_america|eastern_us central_america|central_america venezuela
venezuela peru|venezuela brazil|peru brazil|peru argentina|brazil argentina|brazil north_africa
iceland great_britain|iceland scandinavia|great_britain scandinavia|great_britain northern_europe
great_britain western_europe|scandinavia northern_europe|scandinavia ukraine
northern_europe ukraine|northern_europe southern_europe|northern_europe western_europe
western_europe southern_europe|western_europe north_africa|southern_europe ukraine
southern_europe middle_east|southern_europe egypt|southern_europe north_africa
ukraine middle_east|ukraine afghanistan|ukraine ural|north_africa egypt|north_africa east_africa
north_africa congo|egypt middle_east|egypt east_africa|east_africa middle_east|east_africa congo
east_africa south_africa|east_africa madagascar|congo south_africa|south_africa madagascar
ural siberia|ural china|ural afghanistan|siberia yakutsk|siberia irkutsk|siberia mongolia
siberia china|yakutsk kamchatka|yakutsk irkutsk|kamchatka irkutsk|kamchatka mongolia
kamchatka japan|irkutsk mongolia|mongolia japan|mongolia china|afghanistan china
afghanistan india|afghanistan middle_east|china siam|china india|middle_east india|india siam
siam indonesia|indonesia new_guinea|indonesia western_australia|new_guinea eastern_australia
new_guinea western_australia|western_australia eastern_australia`;

export const EDGES = EDGE_LIST.split(/[|\n]/).map((s) => s.trim().split(' '));
export const NEIGHBORS = {};
for (const id of TERRITORY_IDS) NEIGHBORS[id] = [];
for (const [a, b] of EDGES) { NEIGHBORS[a].push(b); NEIGHBORS[b].push(a); }

// Land outlines. Each group is a set of coastline polygons shared by some
// territories; the browser splits each group between its territories.
export const GROUPS = [
  { ids: ['alaska', 'nwt', 'alberta', 'ontario', 'quebec', 'western_us', 'eastern_us', 'central_america'], polys: [
    [[-166,68],[-156,71],[-140,70],[-128,70],[-115,68],[-100,68],[-95,72],[-85,70],[-82,64],[-92,62],[-94,58],[-85,55],[-79,55],[-78,62],[-70,61],[-64,60],[-60,55],[-56,52],[-60,47],[-66,45],[-70,42],[-74,40],[-76,36],[-81,31],[-80,26],[-82,27],[-84,30],[-89,30],[-94,29],[-97,26],[-97,21],[-94,18],[-90,21],[-87,21],[-88,16],[-84,15],[-83,10],[-77,8],[-80,7],[-85,10],[-92,14],[-96,16],[-105,20],[-106,23],[-110,23],[-112,29],[-117,32],[-121,35],[-124,40],[-124,47],[-127,50],[-133,55],[-138,59],[-146,61],[-152,59],[-158,57],[-164,55],[-162,58],[-165,62],[-166,65]],
    [[-80,63],[-73,62],[-64,65],[-68,70],[-78,73],[-90,72],[-84,68]],
    [[-118,69],[-102,69],[-101,73],[-115,73]],
  ] },
  { ids: ['greenland'], polys: [
    [[-73,78],[-60,81],[-30,81],[-20,80],[-20,74],[-24,70],[-32,68],[-42,61],[-48,61],[-52,65],[-54,70],[-58,75],[-68,77]],
  ] },
  { ids: ['venezuela', 'peru', 'brazil', 'argentina'], polys: [
    [[-77,8],[-72,12],[-63,11],[-55,6],[-50,2],[-44,-2],[-35,-5],[-35,-9],[-39,-14],[-40,-21],[-48,-26],[-53,-34],[-58,-38],[-62,-40],[-65,-45],[-68,-50],[-69,-53],[-72,-53],[-74,-48],[-73,-40],[-71,-30],[-70,-18],[-76,-14],[-81,-6],[-80,-1],[-78,2],[-77,5]],
  ] },
  { ids: ['iceland'], polys: [[[-24,66],[-22,64],[-18,63],[-14,64],[-13,66],[-16,66.5],[-20,66]]] },
  { ids: ['great_britain'], polys: [
    [[-5,50],[1,51],[2,53],[-1,55],[-2,57],[-2,58.5],[-5,58.6],[-6,56],[-5,55],[-3,54],[-4,53],[-5,52],[-4,51.5]],
    [[-10,52],[-6,52],[-6,55],[-8,55],[-10,54]],
  ] },
  { ids: ['scandinavia', 'northern_europe', 'western_europe', 'southern_europe', 'ukraine', 'ural', 'siberia', 'yakutsk', 'kamchatka', 'irkutsk', 'mongolia', 'afghanistan', 'china', 'middle_east', 'india', 'siam'], polys: [
    [[-9,43],[-9,37],[-6,36],[-2,37],[0,39],[3,42],[6,43],[9,44],[12,42],[16,38],[16,40],[18,40],[13,45],[15,45],[19,42],[20,39],[23,37],[24,40],[26,41],[27,38],[28,36],[33,36],[36,36],[35,33],[34,31],[35,28],[39,22],[43,13],[45,13],[52,16],[57,19],[59,22],[56,26],[52,24],[50,26],[48,29],[50,30],[56,27],[62,25],[67,25],[70,21],[73,16],[77,8],[80,10],[80,15],[86,20],[89,22],[92,22],[94,17],[98,16],[98,8],[100,4],[103,1],[104,2],[103,7],[100,13],[103,11],[105,9],[109,12],[108,16],[106,20],[110,21],[117,23],[121,28],[122,31],[120,35],[122,37],[118,38],[121,40],[125,40],[127,35],[129,35],[129,42],[135,44],[141,49],[140,53],[137,54],[142,59],[155,59],[156,51],[160,54],[163,57],[163,60],[170,60],[180,65],[190,66],[185,69],[170,70],[160,70],[150,72],[140,72],[130,71],[120,73],[113,74],[105,78],[95,76],[85,75],[80,73],[70,73],[68,69],[60,69],[55,68],[45,68],[42,66],[40,67],[33,69],[28,71],[20,70],[15,68],[12,65],[8,63],[5,61],[6,58],[8,58],[11,59],[12,56],[14,55],[16,56],[18,59],[17,61],[21,63],[25,65],[22,62],[22,60],[30,60],[23,59],[21,57],[21,55],[14,54],[11,54],[10,57],[8,57],[8,54],[4,52],[2,51],[-2,48],[-4,48],[-1,46],[-2,44]],
  ] },
  { ids: ['japan'], polys: [[[130,31],[132,34],[135,34],[140,35],[141,38],[142,41],[141,43],[145,44],[142,45.5],[140,43],[140,40],[139,37],[136,36],[133,35.5],[130,33.5]]] },
  { ids: ['north_africa', 'egypt', 'east_africa', 'congo', 'south_africa'], polys: [
    [[-17,21],[-16,28],[-10,30],[-9,33],[-6,36],[0,36],[10,37],[11,33],[20,31],[25,32],[32,31],[34,30],[33,28],[35,24],[38,18],[43,12],[51,12],[51,10],[48,5],[40,-2],[39,-7],[40,-11],[40,-15],[35,-22],[33,-26],[30,-31],[26,-34],[20,-35],[18,-32],[15,-27],[12,-18],[13,-12],[12,-5],[9,-1],[9,4],[5,6],[0,5],[-5,5],[-8,4],[-13,8],[-17,14]],
  ] },
  { ids: ['madagascar'], polys: [[[44,-25],[47,-25],[50,-16],[49,-12],[47,-15],[44,-17]]] },
  { ids: ['indonesia'], polys: [
    [[95,5],[98,4],[104,-2],[106,-6],[102,-4],[99,0]],
    [[105,-6],[110,-6],[114,-7],[114,-8.5],[108,-8],[105,-7]],
    [[109,1],[110,-3],[114,-4],[116,-2],[119,1],[118,5],[116,7],[113,3],[110,2]],
    [[119,-1],[121,1],[125,1.5],[121,-0.5],[123,-5],[120,-5.5]],
  ] },
  { ids: ['new_guinea'], polys: [[[131,-1],[135,-3],[138,-2],[141,-3],[145,-4],[148,-6],[150,-10],[147,-9],[143,-9],[141,-9],[138,-8],[137,-5],[133,-4]]] },
  { ids: ['western_australia', 'eastern_australia'], polys: [
    [[114,-22],[114,-26],[115,-34],[118,-35],[124,-34],[130,-32],[135,-35],[138,-34],[140,-38],[146,-39],[150,-37],[153,-31],[153,-25],[149,-20],[146,-18],[145,-14],[142,-11],[141,-16],[136,-15],[137,-12],[132,-11],[129,-15],[126,-14],[122,-17],[120,-20]],
    [[145,-41],[148,-41],[147,-43.5]],
  ] },
];

// Inland seas drawn on top of the land.
export const WATER = [
  [[28,41],[28,44],[30,46],[33,45],[36,45],[38,47],[39,44],[41,42],[36,41],[31,41]],
  [[47,45],[50,47],[53,46],[52,42],[54,40],[54,37],[50,37],[49,40],[47,42]],
];
