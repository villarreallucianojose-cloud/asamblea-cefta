const TOTAL_DELEGATES = 33;
const PRESIDENT_ID = 101;
const CD_IDS = [101, 102, 103, 104, 105, 106, 107, 108];
const VALID_IDS = new Set([
  ...Array.from({ length: TOTAL_DELEGATES }, (_, i) => i + 1),
  ...CD_IDS
]);

function getPinsMap() {
  try {
    return JSON.parse(process.env.ASSEMBLY_PINS_JSON || '{}');
  } catch {
    return {};
  }
}

function createInitialState() {
  return {
    topic: 'Tratamiento del Orden del Día (33 Bancas + Presidencia CD)',
    fase: 'espera',
    seats: Array.from(VALID_IDS).map((id) => ({
      id,
      present: false,
      vote: 'none'
    }))
  };
}

const store = globalThis.__ceftaAssemblyStore || {
  revision: 1,
  state: createInitialState()
};
globalThis.__ceftaAssemblyStore = store;

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    return res.status(200).json({ revision: store.revision, state: store.state });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const seatId = Number(body.seatId);
  const pin = String(body.pin || '').trim();
  const action = String(body.action || '');

  if (!VALID_IDS.has(seatId)) {
    return res.status(400).json({ error: 'Banca inválida' });
  }

  const pins = getPinsMap();
  const expectedPin = pins[String(seatId)];
  if (!expectedPin || pin !== String(expectedPin)) {
    return res.status(401).json({ error: 'PIN incorrecto' });
  }

  if (action === 'checkPin') {
    return res.status(200).json({ ok: true, revision: store.revision, state: store.state });
  }

  const seat = store.state.seats.find((s) => s.id === seatId);
  const isPresident = seatId === PRESIDENT_ID;

  if (action === 'attendance') {
    seat.present = Boolean(body.present);
    if (!seat.present) seat.vote = 'none';
    store.revision += 1;
    return res.status(200).json({ revision: store.revision, state: store.state });
  }

  if (action === 'vote') {
    const canVote = seatId <= TOTAL_DELEGATES || isPresident;
    if (!canVote) {
      return res.status(403).json({ error: 'Esta secretaría no tiene voto en Asamblea' });
    }
    if (store.state.fase !== 'votacion') {
      return res.status(409).json({ error: 'La votación no está activa' });
    }
    if (!seat.present) {
      return res.status(409).json({ error: 'Debés dar el presente para votar' });
    }
    if (!['A', 'N', 'AB'].includes(body.vote)) {
      return res.status(400).json({ error: 'Tipo de voto inválido' });
    }
    if (seat.vote !== 'none' && !isPresident) {
      return res.status(409).json({ error: 'Tu voto ya fue registrado' });
    }
    seat.vote = body.vote;
    store.revision += 1;
    return res.status(200).json({ revision: store.revision, state: store.state });
  }

  if (!isPresident) {
    return res.status(403).json({ error: 'Acción reservada a Presidencia' });
  }

  if (action === 'phase' && ['espera', 'debate', 'votacion', 'resultado'].includes(body.phase)) {
    store.state.fase = body.phase;
    store.revision += 1;
  } else if (action === 'topic') {
    store.state.topic = String(body.topic || '').trim().slice(0, 250) || createInitialState().topic;
    store.revision += 1;
  } else if (action === 'resetVotes') {
    store.state.seats.forEach((s) => { s.vote = 'none'; });
    store.revision += 1;
  } else if (action === 'resetAssembly') {
    store.state = createInitialState();
    store.revision += 1;
  } else {
    return res.status(400).json({ error: 'Acción no reconocida' });
  }

  return res.status(200).json({ revision: store.revision, state: store.state });
}
