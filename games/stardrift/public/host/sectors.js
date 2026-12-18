// 4 Deep-Space Sectors + Dreadnought Core for Stardrift

import { WORLD_W, WORLD_H } from "../shared/constants.js";

const CX = WORLD_W / 2;
const CY = WORLD_H / 2;

export const SECTORS = [
  {
    id: "nebula",
    name: "Binary Nebula",
    subtitle: "Violet crystal fields & classic wrap-around dogfighting",
    theme: {
      bgTop: "#050314",
      bgBot: "#12092b",
      nebulaA: "rgba(175, 75, 255, 0.22)",
      nebulaB: "rgba(46, 232, 255, 0.16)",
      nebulaC: "rgba(255, 130, 65, 0.12)",
      edgeGlow: "#c77dff",
    },
    gravityWell: null,
    wormholes: [],
    solarCore: null,
    asteroidCount: 7,
    spawns: [
      [190, 180], [1090, 540], [1090, 180], [190, 540],
      [640, 130], [640, 590], [150, 360], [1130, 360],
    ],
  },
  {
    id: "singularity",
    name: "Singularity Core",
    subtitle: "Central Black Hole curves both starfighters & plasma bolts!",
    theme: {
      bgTop: "#03040f",
      bgBot: "#0e0621",
      nebulaA: "rgba(130, 65, 255, 0.24)",
      nebulaB: "rgba(255, 95, 165, 0.16)",
      nebulaC: "rgba(56, 243, 255, 0.14)",
      edgeGlow: "#ff5ec9",
    },
    gravityWell: {
      x: CX,
      y: CY,
      strength: 26500000, // smooth orbital pull
      eventHorizon: 42,
      influenceR: 380,
    },
    wormholes: [],
    solarCore: null,
    asteroidCount: 6,
    spawns: [
      [210, 190], [1070, 530], [1070, 190], [210, 530],
      [640, 115], [640, 605], [160, 360], [1120, 360],
    ],
  },
  {
    id: "hypergate",
    name: "Hypergate Station",
    subtitle: "Linked warp portals — fly or shoot lasers through wormholes!",
    theme: {
      bgTop: "#020c17",
      bgBot: "#071a30",
      nebulaA: "rgba(46, 232, 255, 0.22)",
      nebulaB: "rgba(50, 240, 150, 0.14)",
      nebulaC: "rgba(199, 125, 255, 0.14)",
      edgeGlow: "#2ee8ff",
    },
    gravityWell: null,
    wormholes: [
      { id: "A", pair: "B", x: 310, y: 215, r: 34, color: "#2ee8ff" },
      { id: "B", pair: "A", x: 970, y: 505, r: 34, color: "#2ee8ff" },
      { id: "C", pair: "D", x: 970, y: 215, r: 34, color: "#ff5ec9" },
      { id: "D", pair: "C", x: 310, y: 505, r: 34, color: "#ff5ec9" },
    ],
    solarCore: null,
    asteroidCount: 5,
    spawns: [
      [150, 360], [1130, 360], [640, 130], [640, 590],
      [165, 145], [1115, 575], [1115, 145], [165, 575],
    ],
  },
  {
    id: "solar",
    name: "Solar Forge",
    subtitle: "Pulsing central star fires sweeping twin Solar Flare beams!",
    theme: {
      bgTop: "#140509",
      bgBot: "#260c0e",
      nebulaA: "rgba(255, 120, 43, 0.24)",
      nebulaB: "rgba(255, 190, 46, 0.16)",
      nebulaC: "rgba(255, 66, 104, 0.15)",
      edgeGlow: "#ffbe2e",
    },
    gravityWell: null,
    wormholes: [],
    solarCore: {
      x: CX,
      y: CY,
      r: 48,
      cycleDur: 7.5,
      telegraphDur: 1.5,
      beamDur: 2.8,
      rotSpeed: 0.42,
    },
    asteroidCount: 6,
    spawns: [
      [190, 180], [1090, 540], [1090, 180], [190, 540],
      [640, 115], [640, 605], [150, 360], [1130, 360],
    ],
  },
];

export const BOSS_SECTOR = {
  id: "dreadnought",
  name: "Dreadnought Core",
  subtitle: "Co-Op Boss Raid · Destroy the 3-phase Dreadnought Titan!",
  theme: {
    bgTop: "#0e030d",
    bgBot: "#1c081f",
    nebulaA: "rgba(255, 46, 85, 0.22)",
    nebulaB: "rgba(199, 125, 255, 0.18)",
    nebulaC: "rgba(56, 243, 255, 0.12)",
    edgeGlow: "#ff4268",
  },
  gravityWell: null,
  wormholes: [],
  solarCore: null,
  asteroidCount: 4,
  spawns: [
    [180, 180], [1100, 180], [180, 540], [1100, 540],
    [140, 360], [1140, 360], [420, 600], [860, 600],
  ],
};
