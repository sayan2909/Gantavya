import { findNearStops } from "../db/queries/reads.js";
import { buildLegFare, buildStopRef, localizeDirections } from "../routers/_mappers.js";

export const WALK_M_PER_MIN = 75.0;
export const DETOUR = 1.3;
export const SNAP_RADIUS_M = 800.0;
export const SNAP_K = 5;
export const TRANSFER_PENALTY_MIN = 8.0;
export const TRANSFER_PENALTY_COMFORTABLE_MIN = 15.0;
export const K_CANDIDATES = 6;
export const MAX_TRANSFERS = 3;

export const LAMBDA_BY_PREF = {
  cheapest: 1.5,
  fastest: 0.05,
  comfortable: 0.3,
};

export const SCORE_WEIGHTS = {
  cheapest: [0.55, 0.25, 0.1, 0.1],
  fastest: [0.1, 0.6, 0.15, 0.15],
  comfortable: [0.15, 0.25, 0.4, 0.2],
};

export const TICKET_MODES = new Set([
  "metro",
  "local_train",
  "train",
  "tram",
  "flight",
  "city_bus",
]);

export const CONFIDENCE_RANK = {
  unverified: 0,
  early: 1,
  good: 2,
  strong: 3,
  official: 4,
};

export function haversineM(lat1, lng1, lat2, lng2) {
  const r = 6371000.0;
  const toRad = (deg) => (deg * Math.PI) / 180.0;
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dp = toRad(lat2 - lat1);
  const dl = toRad(lng2 - lng1);
  const a = Math.sin(dp / 2.0) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2.0) ** 2;
  return 2.0 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1.0 - a));
}

export function computeWaitMinutes(row) {
  const schedType = row.ls_schedule_type;
  const params = row.ls_params || {};
  const mode = String(row.mode);

  if (schedType === "frequency") {
    const interval = params.interval_min;
    if (interval !== null && interval !== undefined) {
      return Math.max(0, Math.round(Number(interval) / 2.0));
    }
  }
  if (schedType === "fills_up") {
    const medianWait = row.lf_median_wait_min;
    if (medianWait !== null && medianWait !== undefined) {
      return Math.max(0, Math.round(Number(medianWait)));
    }
    return 12;
  }
  if (schedType === "on_demand") return 5;
  if (mode === "metro") return 6;
  if (mode === "local_train") return 10;
  return 0;
}

function buildScheduleNote(row) {
  const schedType = row.ls_schedule_type;
  if (!schedType) return null;
  const params = row.ls_params || {};
  const parts = [String(schedType)];
  if (params.interval_min !== null && params.interval_min !== undefined) {
    parts.push(`every ${params.interval_min} min`);
  }
  if (params.first && params.last) {
    parts.push(`${params.first}-${params.last}`);
  }
  return parts.join(" · ");
}

function createDiGraph() {
  return {
    nodes: new Map(),
    adj: new Map(),
    addNode(id, attrs = {}) {
      this.nodes.set(id, attrs);
      if (!this.adj.has(id)) this.adj.set(id, new Map());
    },
    addEdge(u, v, attrs = {}) {
      if (!this.adj.has(u)) this.addNode(u);
      if (!this.adj.has(v)) this.addNode(v);
      this.adj.get(u).set(v, attrs);
    },
    getEdgeData(u, v) {
      return this.adj.get(u)?.get(v) ?? null;
    },
    clone() {
      const copy = createDiGraph();
      for (const [id, attrs] of this.nodes.entries()) {
        copy.nodes.set(id, attrs);
      }
      for (const [u, neighbors] of this.adj.entries()) {
        copy.adj.set(u, new Map(neighbors));
      }
      return copy;
    },
  };
}

class MinHeap {
  constructor() {
    this.items = [];
  }
  push(item) {
    this.items.push(item);
    let idx = this.items.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.items[parent][0] <= this.items[idx][0]) break;
      [this.items[parent], this.items[idx]] = [this.items[idx], this.items[parent]];
      idx = parent;
    }
  }
  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      let idx = 0;
      const len = this.items.length;
      while (true) {
        let smallest = idx;
        const left = 2 * idx + 1;
        const right = 2 * idx + 2;
        if (left < len && this.items[left][0] < this.items[smallest][0]) smallest = left;
        if (right < len && this.items[right][0] < this.items[smallest][0]) smallest = right;
        if (smallest === idx) break;
        [this.items[idx], this.items[smallest]] = [this.items[smallest], this.items[idx]];
        idx = smallest;
      }
    }
    return top;
  }
  get size() {
    return this.items.length;
  }
}

function dijkstra(workGraph, start, end, weightFn, blockedNodes, blockedEdges) {
  if (!workGraph.adj.has(start) || !workGraph.adj.has(end)) return null;
  if (blockedNodes.has(start) || blockedNodes.has(end)) return null;

  const dist = new Map();
  const prev = new Map();
  const heap = new MinHeap();
  dist.set(start, 0.0);
  heap.push([0.0, start]);

  while (heap.size > 0) {
    const [d, u] = heap.pop();
    if (d > (dist.get(u) ?? Infinity)) continue;
    if (u === end) {
      const path = [];
      let cur = end;
      while (cur !== undefined) {
        path.push(cur);
        cur = prev.get(cur);
      }
      path.reverse();
      return { cost: d, path };
    }

    const neighbors = workGraph.adj.get(u);
    if (!neighbors) continue;
    for (const [v, attrs] of neighbors.entries()) {
      if (blockedNodes.has(v)) continue;
      if (blockedEdges.has(`${u}\0${v}`)) continue;
      const w = weightFn(u, v, attrs);
      if (w === null || w === undefined) continue;
      const nd = d + w;
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd);
        prev.set(v, u);
        heap.push([nd, v]);
      }
    }
  }
  return null;
}

function pathCost(workGraph, path, weightFn) {
  let total = 0.0;
  for (let i = 0; i < path.length - 1; i++) {
    const attrs = workGraph.getEdgeData(path[i], path[i + 1]);
    if (!attrs) return Infinity;
    const w = weightFn(path[i], path[i + 1], attrs);
    if (w === null || w === undefined) return Infinity;
    total += w;
  }
  return total;
}

function shortestSimplePaths(workGraph, start, end, weightFn, maxPaths) {
  const emptySet = new Set();
  const first = dijkstra(workGraph, start, end, weightFn, emptySet, emptySet);
  if (!first) return [];

  const results = [first];
  const candidateMap = new Map();

  for (let k = 1; k < maxPaths; k++) {
    const prevPath = results[k - 1].path;
    for (let i = 0; i < prevPath.length - 1; i++) {
      const spurNode = prevPath[i];
      const rootPath = prevPath.slice(0, i + 1);
      const rootKey = rootPath.join("\0");

      const blockedEdges = new Set();
      for (const item of results) {
        if (item.path.length > i + 1 && item.path.slice(0, i + 1).join("\0") === rootKey) {
          blockedEdges.add(`${item.path[i]}\0${item.path[i + 1]}`);
        }
      }

      const blockedNodes = new Set(rootPath.slice(0, -1));
      const spur = dijkstra(workGraph, spurNode, end, weightFn, blockedNodes, blockedEdges);
      if (spur) {
        const totalPath = [...rootPath.slice(0, -1), ...spur.path];
        const pathKey = totalPath.join("\0");
        if (!candidateMap.has(pathKey)) {
          const cost = pathCost(workGraph, totalPath, weightFn);
          if (Number.isFinite(cost)) {
            candidateMap.set(pathKey, { cost, path: totalPath });
          }
        }
      }
    }

    if (candidateMap.size === 0) break;

    let bestKey = null;
    let bestCand = null;
    for (const [key, cand] of candidateMap.entries()) {
      if (bestCand === null || cand.cost < bestCand.cost) {
        bestCand = cand;
        bestKey = key;
      }
    }
    if (!bestCand || bestKey === null) break;
    candidateMap.delete(bestKey);
    results.push(bestCand);
  }

  return results.map((r) => r.path);
}

export function buildGraphFromData(stops, legs, transfers) {
  const g = createDiGraph();
  const stopsMap = new Map();
  const legsMap = new Map();

  for (const stop of stops) {
    const sid = String(stop.id);
    stopsMap.set(sid, stop);
    g.addNode(`stop:${sid}`, { kind: "stop", stop_id: sid });
  }

  for (const leg of legs) {
    const fromId = String(leg.from_stop);
    const toId = String(leg.to_stop);
    if (!stopsMap.has(fromId) || !stopsMap.has(toId)) continue;

    const lid = String(leg.id);
    const legFare = buildLegFare(leg);
    const waitMin = computeWaitMinutes(leg);
    legsMap.set(lid, leg);
    const legNode = `leg:${lid}`;

    g.addNode(legNode, { kind: "leg", leg_id: lid });
    g.addEdge(`stop:${fromId}`, legNode, {
      kind: "board",
      leg_id: lid,
      mode: String(leg.mode),
      typical_minutes: Number(leg.typical_minutes),
      wait_minutes: waitMin,
      leg_fare: legFare,
    });
    g.addEdge(legNode, `stop:${toId}`, {
      kind: "alight",
      leg_id: lid,
      mode: String(leg.mode),
    });
  }

  for (const transfer of transfers) {
    const fromId = String(transfer.from_stop);
    const toId = String(transfer.to_stop);
    if (!stopsMap.has(fromId) || !stopsMap.has(toId)) continue;

    g.addEdge(`stop:${fromId}`, `stop:${toId}`, {
      kind: "transfer",
      mode: "walk",
      walk_minutes: Number(transfer.walk_minutes),
      step_free: Boolean(transfer.step_free),
      directions: transfer.directions || [],
    });
  }

  return { graph: g, stops: stopsMap, legs: legsMap };
}

export async function buildGraph(conn) {
  const stopsRes = await conn.query(
    `
    SELECT
      id::text AS id,
      name,
      name_bn,
      ST_Y(location::geometry) AS lat,
      ST_X(location::geometry) AS lng,
      landmark_hint,
      landmark_hint_bn,
      photo_urls,
      region_code
    FROM stops
    WHERE status = 'verified'
    `,
  );

  const legsRes = await conn.query(
    `
    SELECT
      l.id::text AS id,
      l.from_stop::text AS from_stop,
      l.to_stop::text AS to_stop,
      l.mode,
      l.operator,
      l.vehicle_type,
      l.fare_basis,
      l.fare_type,
      l.official_fare,
      l.seed_fare_low,
      l.seed_fare_high,
      l.typical_minutes,
      l.distance_km,
      l.reliability,
      l.directions,
      l.notes,
      l.last_verified_at,
      lf.median AS lf_median,
      lf.low AS lf_low,
      lf.high AS lf_high,
      lf.n_reports AS lf_n_reports,
      lf.confidence AS lf_confidence,
      lf.possible_change AS lf_possible_change,
      lf.median_wait_min AS lf_median_wait_min,
      ls.schedule_type AS ls_schedule_type,
      ls.params AS ls_params
    FROM legs l
    LEFT JOIN leg_fares lf ON lf.leg_id = l.id
    LEFT JOIN leg_schedules ls ON ls.leg_id = l.id
    WHERE l.status = 'verified'
    `,
  );

  const transfersRes = await conn.query(
    `
    SELECT
      from_stop::text AS from_stop,
      to_stop::text AS to_stop,
      walk_minutes,
      step_free,
      directions
    FROM transfers
    `,
  );

  return buildGraphFromData(stopsRes.rows, legsRes.rows, transfersRes.rows);
}

async function snapPoint(graph, point, conn) {
  if ("stop_id" in point) {
    return graph.stops.has(point.stop_id) ? [[point.stop_id, 0.0]] : [];
  }

  if (conn !== null && conn !== undefined) {
    const nearRows = await findNearStops(conn, point.lat, point.lng, SNAP_RADIUS_M, null, SNAP_K);
    const snapped = [];
    for (const row of nearRows) {
      const sid = String(row.id);
      if (graph.stops.has(sid)) {
        const walkMin = (Number(row.distance_m) * DETOUR) / WALK_M_PER_MIN;
        snapped.push([sid, walkMin]);
      }
    }
    return snapped;
  }

  const distances = [];
  for (const [sid, stop] of graph.stops.entries()) {
    const distM = haversineM(point.lat, point.lng, Number(stop.lat), Number(stop.lng));
    if (distM <= SNAP_RADIUS_M) {
      distances.push([distM, sid]);
    }
  }
  distances.sort((a, b) => a[0] - b[0]);
  return distances
    .slice(0, SNAP_K)
    .map(([distM, sid]) => [sid, (distM * DETOUR) / WALK_M_PER_MIN]);
}

function virtualCoordRef(point, label) {
  return {
    id: null,
    name: label,
    name_bn: null,
    lat: point.lat,
    lng: point.lng,
    landmark_hint: null,
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function perPersonFareTuple(fare, groupSize) {
  const divisor = fare.basis === "per_vehicle" ? Number(groupSize) : 1.0;
  const med = fare.median !== null && fare.median !== undefined ? round2(fare.median / divisor) : null;
  const low = fare.low !== null && fare.low !== undefined ? round2(fare.low / divisor) : null;
  const high = fare.high !== null && fare.high !== undefined ? round2(fare.high / divisor) : null;
  return [med, low, high];
}

function pathToJourney(graph, path, { request, originCoord, destCoord, workGraph }) {
  const lang = request.lang || "en";
  const journeyLegs = [];
  let transitLegCount = 0;
  const reliabilities = [];
  const legSig = [];

  let idx = 0;
  while (idx < path.length - 1) {
    const u = path[idx];
    const v = path[idx + 1];
    const edge = workGraph.getEdgeData(u, v) || {};
    const kind = edge.kind;

    if (kind === "virtual_walk") {
      const minutes = Math.max(1, Math.round(Number(edge.walk_minutes)));
      let fromRef;
      let toRef;
      if (u === "__origin__") {
        const toStop = graph.stops.get(v.split(":", 2)[1]);
        fromRef = virtualCoordRef(originCoord, "Origin");
        toRef = buildStopRef(toStop, { lang });
      } else {
        const fromStop = graph.stops.get(u.split(":", 2)[1]);
        fromRef = buildStopRef(fromStop, { lang });
        toRef = virtualCoordRef(destCoord, "Destination");
      }
      journeyLegs.push({
        leg_id: null,
        mode: "walk",
        from: fromRef,
        to: toRef,
        minutes,
        wait_minutes: 0,
        fare: null,
        schedule_note: null,
        directions: [],
        photo_url: null,
      });
      idx += 1;
      continue;
    }

    if (kind === "transfer") {
      const fromStop = graph.stops.get(u.split(":", 2)[1]);
      const toStop = graph.stops.get(v.split(":", 2)[1]);
      journeyLegs.push({
        leg_id: null,
        mode: "walk",
        from: buildStopRef(fromStop, { lang }),
        to: buildStopRef(toStop, { lang }),
        minutes: Math.max(1, Number(edge.walk_minutes)),
        wait_minutes: 0,
        fare: null,
        schedule_note: edge.step_free ? "step-free" : null,
        directions: localizeDirections(edge.directions, lang),
        photo_url: null,
      });
      legSig.push(`walk:${u}->${v}`);
      idx += 1;
      continue;
    }

    if (kind === "board") {
      const legId = String(edge.leg_id);
      const legRow = graph.legs.get(legId);
      const w = path[idx + 2];
      const fromStop = graph.stops.get(u.split(":", 2)[1]);
      const toStop = graph.stops.get(w.split(":", 2)[1]);
      const legFare = edge.leg_fare || null;
      const photos = fromStop.photo_urls || [];
      journeyLegs.push({
        leg_id: legId,
        mode: String(legRow.mode),
        from: buildStopRef(fromStop, { lang }),
        to: buildStopRef(toStop, { lang }),
        minutes: Number(legRow.typical_minutes),
        wait_minutes: Number(edge.wait_minutes),
        fare: legFare,
        schedule_note: buildScheduleNote(legRow),
        directions: localizeDirections(legRow.directions, lang),
        photo_url: photos.length > 0 ? String(photos[0]) : null,
      });
      transitLegCount += 1;
      reliabilities.push(Number(legRow.reliability));
      legSig.push(legId);
      idx += 2;
      continue;
    }

    idx += 1;
  }

  if (journeyLegs.length === 0) return null;

  const transfers = Math.max(0, transitLegCount - 1);
  const maxTransfers = request.max_transfers ?? MAX_TRANSFERS;
  if (transfers > maxTransfers) return null;

  const avoidSet = new Set(request.avoid_modes || []);
  if (journeyLegs.some((leg) => avoidSet.has(leg.mode))) return null;

  const totalMinutes = journeyLegs.reduce((sum, leg) => sum + leg.minutes + leg.wait_minutes, 0);
  const waitMinutes = journeyLegs.reduce((sum, leg) => sum + leg.wait_minutes, 0);

  let ticketSum = 0.0;
  let trueSum = 0.0;
  let lowSum = 0.0;
  let highSum = 0.0;
  let hasFare = false;
  let hasLowHigh = true;
  let minConfRank = CONFIDENCE_RANK.official;
  let lowestConf = "official";

  for (const leg of journeyLegs) {
    if (leg.fare === null) continue;
    hasFare = true;
    const [ppMed, ppLow, ppHigh] = perPersonFareTuple(leg.fare, request.group_size || 1);
    if (ppMed !== null) {
      trueSum += ppMed;
      if (TICKET_MODES.has(leg.mode)) {
        ticketSum += ppMed;
      }
    }
    if (ppLow !== null && ppHigh !== null) {
      lowSum += ppLow;
      highSum += ppHigh;
    } else {
      hasLowHigh = false;
    }
    const rank = CONFIDENCE_RANK[leg.fare.confidence];
    if (rank < minConfRank) {
      minConfRank = rank;
      lowestConf = leg.fare.confidence;
    }
  }

  const journeyFare = !hasFare
    ? {
        ticket_total: null,
        true_cost: null,
        low: null,
        high: null,
        confidence: "unverified",
      }
    : {
        ticket_total: round2(ticketSum),
        true_cost: round2(trueSum),
        low: hasLowHigh ? round2(lowSum) : null,
        high: hasLowHigh ? round2(highSum) : null,
        confidence: lowestConf,
      };

  let reliability = 1.0;
  for (const r of reliabilities) {
    reliability *= r;
  }

  const sigKey = legSig.join("|");
  return {
    journey: {
      id: `j-${legSig.join("-").slice(0, 40)}`,
      label: null,
      tier: 1,
      total_minutes: totalMinutes,
      wait_minutes: waitMinutes,
      transfers,
      fare: journeyFare,
      reliability: Math.round(reliability * 1000) / 1000,
      legs: journeyLegs,
      booking_links: [],
      notice: null,
    },
    sigKey,
  };
}

function normalize(val, minVal, maxVal) {
  if (maxVal <= minVal) return 0.0;
  return (val - minVal) / (maxVal - minVal);
}

function compareTuples(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}

export async function findJourneys(graph, request, conn = null) {
  if ("stop_id" in request.origin && "stop_id" in request.destination) {
    if (request.origin.stop_id === request.destination.stop_id) return [];
  }

  const originSnaps = await snapPoint(graph, request.origin, conn);
  const destSnaps = await snapPoint(graph, request.destination, conn);
  if (originSnaps.length === 0 || destSnaps.length === 0) return [];

  const workGraph = graph.graph.clone();
  const originCoord = "lat" in request.origin ? request.origin : null;
  const destCoord = "lat" in request.destination ? request.destination : null;

  let startNode;
  if (originCoord !== null) {
    startNode = "__origin__";
    workGraph.addNode(startNode, { kind: "virtual" });
    for (const [sid, walkMin] of originSnaps) {
      workGraph.addEdge(startNode, `stop:${sid}`, {
        kind: "virtual_walk",
        mode: "walk",
        walk_minutes: walkMin,
      });
    }
  } else {
    startNode = `stop:${originSnaps[0][0]}`;
  }

  let endNode;
  if (destCoord !== null) {
    endNode = "__dest__";
    workGraph.addNode(endNode, { kind: "virtual" });
    for (const [sid, walkMin] of destSnaps) {
      workGraph.addEdge(`stop:${sid}`, endNode, {
        kind: "virtual_walk",
        mode: "walk",
        walk_minutes: walkMin,
      });
    }
  } else {
    endNode = `stop:${destSnaps[0][0]}`;
  }

  const avoidSet = new Set(request.avoid_modes || []);
  const groupSize = request.group_size || 1;
  const candidatesBySig = new Map();

  for (const pref of ["cheapest", "fastest", "comfortable"]) {
    const lam = LAMBDA_BY_PREF[pref];
    const penalty = pref === "comfortable" ? TRANSFER_PENALTY_COMFORTABLE_MIN : TRANSFER_PENALTY_MIN;

    const weightFn = (_u, _v, attrs) => {
      if (avoidSet.has(attrs.mode)) return null;
      const kind = attrs.kind;
      if (kind === "board") {
        const legFare = attrs.leg_fare;
        let ppFare = 0.0;
        if (legFare && legFare.median !== null && legFare.median !== undefined) {
          const divisor = legFare.basis === "per_vehicle" ? Number(groupSize) : 1.0;
          ppFare = Number(legFare.median) / divisor;
        }
        return (
          Number(attrs.typical_minutes) +
          Number(attrs.wait_minutes) +
          lam * ppFare +
          penalty
        );
      }
      if (kind === "alight") return 0.0;
      if (kind === "transfer" || kind === "virtual_walk") {
        return Math.max(0.0, Number(attrs.walk_minutes));
      }
      return 0.0;
    };

    const paths = shortestSimplePaths(workGraph, startNode, endNode, weightFn, K_CANDIDATES);
    for (const p of paths) {
      const built = pathToJourney(graph, p, {
        request,
        originCoord,
        destCoord,
        workGraph,
      });
      if (!built) continue;
      if (!candidatesBySig.has(built.sigKey)) {
        candidatesBySig.set(built.sigKey, built.journey);
      }
    }
  }

  const candidates = Array.from(candidatesBySig.values());
  if (candidates.length === 0) return [];

  const prices = candidates.map((c) => (c.fare.true_cost !== null ? c.fare.true_cost : 0.0));
  const times = candidates.map((c) => Number(c.total_minutes));
  const transfersList = candidates.map((c) => Number(c.transfers));
  const unrels = candidates.map((c) => 1.0 - c.reliability);

  const pMin = Math.min(...prices);
  const pMax = Math.max(...prices);
  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const xMin = Math.min(...transfersList);
  const xMax = Math.max(...transfersList);
  const uMin = Math.min(...unrels);
  const uMax = Math.max(...unrels);

  const scores = candidates.map((_, idx) => {
    const np = normalize(prices[idx], pMin, pMax);
    const nt = normalize(times[idx], tMin, tMax);
    const nxVal = normalize(transfersList[idx], xMin, xMax);
    const nu = normalize(unrels[idx], uMin, uMax);
    const prefScores = {};
    for (const [pref, [wp, wt, wx, wu]] of Object.entries(SCORE_WEIGHTS)) {
      prefScores[pref] = wp * np + wt * nt + wx * nxVal + wu * nu;
    }
    return prefScores;
  });

  const indices = candidates.map((_, i) => i);
  const pickMin = (keyFn) =>
    indices.reduce((best, cur) => (compareTuples(keyFn(cur), keyFn(best)) < 0 ? cur : best));

  const cheapestIdx = pickMin((i) => [prices[i], times[i], transfersList[i]]);
  const fastestIdx = pickMin((i) => [times[i], prices[i], transfersList[i]]);
  const bestIdx = pickMin((i) => [scores[i].comfortable, times[i], prices[i]]);

  const labelsByIdx = new Map();
  labelsByIdx.set(cheapestIdx, "Cheapest");
  if (!labelsByIdx.has(fastestIdx)) labelsByIdx.set(fastestIdx, "Fastest");
  if (!labelsByIdx.has(bestIdx)) labelsByIdx.set(bestIdx, "Best overall");

  const pref = request.preference || "cheapest";
  const prefSort = (a, b) =>
    compareTuples(
      [scores[a][pref], times[a], prices[a]],
      [scores[b][pref], times[b], prices[b]],
    );

  const orderedByPref = [...indices].sort(prefSort);
  const selectedIndices = [];
  for (const specialIdx of [cheapestIdx, fastestIdx, bestIdx]) {
    if (!selectedIndices.includes(specialIdx)) selectedIndices.push(specialIdx);
  }
  for (const idx of orderedByPref) {
    if (selectedIndices.length >= 5) break;
    if (!selectedIndices.includes(idx)) selectedIndices.push(idx);
  }
  selectedIndices.sort(prefSort);

  return selectedIndices.map((idx) => ({
    ...candidates[idx],
    id: `j-${idx + 1}`,
    label: labelsByIdx.get(idx) ?? null,
  }));
}
