import 'reflect-metadata';
import bcrypt from 'bcryptjs';
import type { DataSource } from 'typeorm';
import { City, Zone } from '../../../modules/catalog/domain/entities/index.js';
import { stableUuid } from '../../utils/uuid.js';
import { cityKey } from './cities.seed.js';

interface CityDefinition {
  key: string;
  name: string;
  stateName: string;
}

interface UserDefinition {
  key: string;
  email: string;
  city: string;
  zoneSlugs: string[];
  firstName: string;
  lastName: string;
  birthDate: string;
  gender: string;
  bio: string;
  occupation: string;
  phone: string;
  lookingFor: 'roommate' | 'housing' | 'both';
  cleanliness: number;
  smokes: boolean;
  pets: boolean;
  noise: number;
  visits: 'never' | 'rare' | 'sometimes' | 'often';
  sleep: 'early' | 'regular' | 'late';
  work: 'morning' | 'afternoon' | 'night' | 'remote' | 'flexible';
  cohabitation: 'join_existing_home' | 'find_place_together' | 'any';
  smokingPolicy: 'accept' | 'reject' | 'indifferent';
  petsPolicy: 'accept' | 'reject' | 'indifferent';
  minAge: number;
  maxAge: number;
  budgetMin: string;
  budgetMax: string;
  moveInDate: string;
  landlord?: boolean;
}

interface PropertyDefinition {
  key: string;
  landlord: string;
  city: string;
  zoneSlug: string;
  title: string;
  description: string;
  type: 'room' | 'apartment';
  rent: string;
  deposit: string;
  availableFrom: string;
  bedrooms: number;
  bathrooms: number;
  furnished: boolean;
  petsAllowed: boolean;
  longitude: number;
  latitude: number;
}

interface InterestDefinition {
  key: string;
  from: string;
  to: string;
  action: 'interested' | 'dismissed';
}

interface MatchDefinition {
  key: string;
  first: string;
  second: string;
  status: 'active' | 'unmatched';
  hoursAgo: number;
}

interface ConversationDefinition {
  key: string;
  kind: 'roommate' | 'rental';
  match?: string;
  property?: string;
  initiator?: string;
  first: string;
  second: string;
  status: 'active' | 'closed';
  closedReason?: 'blocked' | 'unmatched';
}

interface MessageDefinition {
  key: string;
  conversation: string;
  sender: string;
  body: string;
  hoursAgo: number;
  read?: boolean;
  delivered?: boolean;
}

interface BlockDefinition {
  blocker: string;
  blocked: string;
}

interface ReportDefinition {
  key: string;
  reporter: string;
  targetType: 'user' | 'property' | 'message';
  targetUser?: string;
  targetProperty?: string;
  targetMessage?: string;
  reason:
    | 'fraud'
    | 'duplicate'
    | 'false_info'
    | 'inappropriate_content'
    | 'harassment'
    | 'other';
  comment: string;
  evidence?: boolean;
}

export interface DemoSeedResult {
  users: number;
  properties: number;
  interests: number;
  matches: number;
  conversations: number;
  messages: number;
  blocks: number;
  reports: number;
}

const CITIES: readonly CityDefinition[] = [
  {
    key: 'puebla',
    name: 'Heroica Puebla de Zaragoza',
    stateName: 'Puebla',
  },
  {
    key: 'cholula-sa',
    name: 'San Andrés Cholula',
    stateName: 'Puebla',
  },
  {
    key: 'cholula-sp',
    name: 'San Pedro Cholula',
    stateName: 'Puebla',
  },
  {
    key: 'monterrey',
    name: 'Monterrey',
    stateName: 'Nuevo León',
  },
  {
    key: 'cdmx',
    name: 'Ciudad de México',
    stateName: 'Ciudad de México',
  },
  {
    key: 'guadalajara',
    name: 'Guadalajara',
    stateName: 'Jalisco',
  },
];

const USERS: readonly UserDefinition[] = [
  {
    key: 'ana',
    email: 'demo.ana@matchroom.local',
    city: 'cdmx',
    zoneSlugs: ['roma-norte', 'condesa'],
    firstName: 'Ana',
    lastName: 'López',
    birthDate: '1998-04-21',
    gender: 'female',
    bio: 'Diseñadora tranquila y ordenada. Busco compartir departamento en Roma o Condesa.',
    occupation: 'Diseñadora gráfica',
    phone: '+525512345601',
    lookingFor: 'both',
    cleanliness: 4,
    smokes: false,
    pets: true,
    noise: 2,
    visits: 'sometimes',
    sleep: 'regular',
    work: 'remote',
    cohabitation: 'any',
    smokingPolicy: 'reject',
    petsPolicy: 'accept',
    minAge: 23,
    maxAge: 35,
    budgetMin: '8000.00',
    budgetMax: '14000.00',
    moveInDate: '2026-12-01',
    landlord: true,
  },
  {
    key: 'luis',
    email: 'demo.luis@matchroom.local',
    city: 'cdmx',
    zoneSlugs: ['roma-norte', 'del-valle-centro'],
    firstName: 'Luis',
    lastName: 'Ramírez',
    birthDate: '1996-09-12',
    gender: 'male',
    bio: 'Ingeniero de software. Busco roomie para compartir un departamento cerca del trabajo.',
    occupation: 'Ingeniero de software',
    phone: '+525512345602',
    lookingFor: 'roommate',
    cleanliness: 3,
    smokes: false,
    pets: false,
    noise: 3,
    visits: 'rare',
    sleep: 'late',
    work: 'flexible',
    cohabitation: 'find_place_together',
    smokingPolicy: 'reject',
    petsPolicy: 'indifferent',
    minAge: 22,
    maxAge: 34,
    budgetMin: '5000.00',
    budgetMax: '9000.00',
    moveInDate: '2027-01-15',
    landlord: true,
  },
  {
    key: 'sofia',
    email: 'demo.sofia@matchroom.local',
    city: 'puebla',
    zoneSlugs: ['angelopolis', 'insurgentes-centro'],
    firstName: 'Sofía',
    lastName: 'Martínez',
    birthDate: '1999-02-11',
    gender: 'female',
    bio: 'Estudio arquitectura y me gusta cocinar. Busco un lugar tranquilo y con luz.',
    occupation: 'Arquitecta',
    phone: '+522212345603',
    lookingFor: 'both',
    cleanliness: 4,
    smokes: false,
    pets: true,
    noise: 2,
    visits: 'rare',
    sleep: 'regular',
    work: 'morning',
    cohabitation: 'join_existing_home',
    smokingPolicy: 'reject',
    petsPolicy: 'accept',
    minAge: 22,
    maxAge: 32,
    budgetMin: '4500.00',
    budgetMax: '8000.00',
    moveInDate: '2026-12-10',
    landlord: true,
  },
  {
    key: 'diego',
    email: 'demo.diego@matchroom.local',
    city: 'puebla',
    zoneSlugs: ['angelopolis', 'fovissste-san-manuel'],
    firstName: 'Diego',
    lastName: ' Hernández',
    birthDate: '1997-07-03',
    gender: 'male',
    bio: 'Trabajo en logística, soy sociable y cuido mucho la limpieza del departamento.',
    occupation: 'Coordinador de logística',
    phone: '+522212345604',
    lookingFor: 'roommate',
    cleanliness: 4,
    smokes: false,
    pets: false,
    noise: 2,
    visits: 'sometimes',
    sleep: 'early',
    work: 'morning',
    cohabitation: 'find_place_together',
    smokingPolicy: 'reject',
    petsPolicy: 'indifferent',
    minAge: 21,
    maxAge: 33,
    budgetMin: '4000.00',
    budgetMax: '7500.00',
    moveInDate: '2026-12-15',
    landlord: true,
  },
  {
    key: 'lucia',
    email: 'demo.lucia@matchroom.local',
    city: 'puebla',
    zoneSlugs: ['insurgentes-centro'],
    firstName: 'Lucía',
    lastName: 'Torres',
    birthDate: '2000-11-28',
    gender: 'female',
    bio: 'Maestra en formación. Me gusta la música, leer y mantener espacios ordenados.',
    occupation: 'Docente',
    phone: '+522212345605',
    lookingFor: 'housing',
    cleanliness: 5,
    smokes: false,
    pets: false,
    noise: 1,
    visits: 'rare',
    sleep: 'early',
    work: 'afternoon',
    cohabitation: 'join_existing_home',
    smokingPolicy: 'reject',
    petsPolicy: 'accept',
    minAge: 23,
    maxAge: 36,
    budgetMin: '3500.00',
    budgetMax: '6000.00',
    moveInDate: '2027-02-01',
    landlord: true,
  },
  {
    key: 'valeria',
    email: 'demo.valeria@matchroom.local',
    city: 'cholula-sa',
    zoneSlugs: ['almanares-cholollan', 'palermo-residencial'],
    firstName: 'Valeria',
    lastName: 'Cruz',
    birthDate: '1995-05-19',
    gender: 'female',
    bio: 'Trabajo remoto y busco un roomie responsable cerca de San Andrés Cholula.',
    occupation: 'Analista de datos',
    phone: '+522212345606',
    lookingFor: 'both',
    cleanliness: 4,
    smokes: false,
    pets: true,
    noise: 2,
    visits: 'sometimes',
    sleep: 'regular',
    work: 'remote',
    cohabitation: 'any',
    smokingPolicy: 'reject',
    petsPolicy: 'accept',
    minAge: 24,
    maxAge: 36,
    budgetMin: '6000.00',
    budgetMax: '10000.00',
    moveInDate: '2026-12-20',
    landlord: true,
  },
  {
    key: 'mateo',
    email: 'demo.mateo@matchroom.local',
    city: 'cholula-sp',
    zoneSlugs: ['cholula', 'cholula-de-rivadabia-centro'],
    firstName: 'Mateo',
    lastName: 'Vargas',
    birthDate: '1998-01-08',
    gender: 'male',
    bio: 'Estudiante de posgrado, tranquilo y siempre dispuesto a ayudar con las tareas del hogar.',
    occupation: 'Estudiante de posgrado',
    phone: '+522212345607',
    lookingFor: 'roommate',
    cleanliness: 3,
    smokes: false,
    pets: false,
    noise: 2,
    visits: 'rare',
    sleep: 'late',
    work: 'afternoon',
    cohabitation: 'find_place_together',
    smokingPolicy: 'reject',
    petsPolicy: 'indifferent',
    minAge: 21,
    maxAge: 30,
    budgetMin: '3000.00',
    budgetMax: '5500.00',
    moveInDate: '2027-01-05',
    landlord: true,
  },
  {
    key: 'fernanda',
    email: 'demo.fernanda@matchroom.local',
    city: 'monterrey',
    zoneSlugs: ['centro', 'monterrey-centro'],
    firstName: 'Fernanda',
    lastName: 'Gómez',
    birthDate: '1994-10-16',
    gender: 'female',
    bio: 'Contadora, organizada y fan de los gatos. Busco un depa céntrico para mudarme.',
    occupation: 'Contadora pública',
    phone: '+528112345608',
    lookingFor: 'both',
    cleanliness: 5,
    smokes: false,
    pets: true,
    noise: 1,
    visits: 'rare',
    sleep: 'early',
    work: 'morning',
    cohabitation: 'join_existing_home',
    smokingPolicy: 'reject',
    petsPolicy: 'accept',
    minAge: 25,
    maxAge: 38,
    budgetMin: '7000.00',
    budgetMax: '12000.00',
    moveInDate: '2026-12-01',
    landlord: true,
  },
  {
    key: 'raul',
    email: 'demo.raul@matchroom.local',
    city: 'monterrey',
    zoneSlugs: ['barrio-san-pedro', 'centro'],
    firstName: 'Raúl',
    lastName: 'Medina',
    birthDate: '1993-03-27',
    gender: 'male',
    bio: 'Vendedor y amante del fútbol. Busco roomie para compartir gastos en San Pedro.',
    occupation: 'Ejecutivo de ventas',
    phone: '+528112345609',
    lookingFor: 'roommate',
    cleanliness: 3,
    smokes: true,
    pets: false,
    noise: 3,
    visits: 'often',
    sleep: 'late',
    work: 'flexible',
    cohabitation: 'find_place_together',
    smokingPolicy: 'indifferent',
    petsPolicy: 'indifferent',
    minAge: 24,
    maxAge: 40,
    budgetMin: '4500.00',
    budgetMax: '8000.00',
    moveInDate: '2027-01-10',
    landlord: true,
  },
  {
    key: 'camila',
    email: 'demo.camila@matchroom.local',
    city: 'guadalajara',
    zoneSlugs: ['guadalajara-centro', 'chapalita'],
    firstName: 'Camila',
    lastName: 'Ruiz',
    birthDate: '1997-12-04',
    gender: 'female',
    bio: 'Ilustradora freelance. Busco un roomie con quien compartir un departamento luminoso.',
    occupation: 'Ilustradora',
    phone: '+523312345610',
    lookingFor: 'both',
    cleanliness: 4,
    smokes: false,
    pets: true,
    noise: 2,
    visits: 'sometimes',
    sleep: 'regular',
    work: 'remote',
    cohabitation: 'any',
    smokingPolicy: 'reject',
    petsPolicy: 'accept',
    minAge: 23,
    maxAge: 35,
    budgetMin: '5000.00',
    budgetMax: '9000.00',
    moveInDate: '2026-12-18',
    landlord: true,
  },
  {
    key: 'emiliano',
    email: 'demo.emiliano@matchroom.local',
    city: 'guadalajara',
    zoneSlugs: ['chapalita', 'guadalajara-centro'],
    firstName: 'Emiliano',
    lastName: 'Soto',
    birthDate: '1996-06-22',
    gender: 'male',
    bio: 'Músico y diseñador. Busco un roomie responsable y buen vecino.',
    occupation: 'Diseñador UX',
    phone: '+523312345611',
    lookingFor: 'roommate',
    cleanliness: 3,
    smokes: true,
    pets: false,
    noise: 4,
    visits: 'often',
    sleep: 'late',
    work: 'night',
    cohabitation: 'find_place_together',
    smokingPolicy: 'indifferent',
    petsPolicy: 'accept',
    minAge: 22,
    maxAge: 34,
    budgetMin: '4000.00',
    budgetMax: '7500.00',
    moveInDate: '2027-01-20',
    landlord: true,
  },
];

const PROPERTIES: readonly PropertyDefinition[] = [
  {
    key: 'cdmx-roma',
    landlord: 'ana',
    city: 'cdmx',
    zoneSlug: 'roma-norte',
    title: 'Departamento luminoso en Roma Norte',
    description: 'Un departamento amueblado con cocina equipada y balcón.',
    type: 'apartment',
    rent: '12500.00',
    deposit: '12500.00',
    availableFrom: '2026-12-01',
    bedrooms: 2,
    bathrooms: 2,
    furnished: true,
    petsAllowed: true,
    longitude: -99.1623,
    latitude: 19.4182,
  },
  {
    key: 'cdmx-condesa',
    landlord: 'luis',
    city: 'cdmx',
    zoneSlug: 'condesa',
    title: 'Recámara en Condesa con internet',
    description: 'Recámara cómoda en departamento compartido, cerca de parques.',
    type: 'room',
    rent: '6800.00',
    deposit: '3400.00',
    availableFrom: '2027-01-15',
    bedrooms: 1,
    bathrooms: 1,
    furnished: true,
    petsAllowed: false,
    longitude: -99.1741,
    latitude: 19.4112,
  },
  {
    key: 'puebla-angelopolis',
    landlord: 'sofia',
    city: 'puebla',
    zoneSlug: 'angelopolis',
    title: 'Departamento en Angelópolis',
    description: 'Departamento con terraza, estacionamiento y areas comunes.',
    type: 'apartment',
    rent: '9500.00',
    deposit: '9500.00',
    availableFrom: '2026-12-10',
    bedrooms: 2,
    bathrooms: 2,
    furnished: false,
    petsAllowed: true,
    longitude: -98.2064,
    latitude: 19.0412,
  },
  {
    key: 'puebla-centro',
    landlord: 'diego',
    city: 'puebla',
    zoneSlug: 'insurgentes-centro',
    title: 'Recámara céntrica en Puebla',
    description: 'Recámara amueblada cerca de servicios y transporte.',
    type: 'room',
    rent: '5200.00',
    deposit: '2600.00',
    availableFrom: '2026-12-15',
    bedrooms: 1,
    bathrooms: 1,
    furnished: true,
    petsAllowed: false,
    longitude: -98.1981,
    latitude: 19.0551,
  },
  {
    key: 'cholula-almanares',
    landlord: 'valeria',
    city: 'cholula-sa',
    zoneSlug: 'almanares-cholollan',
    title: 'Departamento en Almanares Cholollan',
    description: 'Departamento nuevo con jardín y área de lavado.',
    type: 'apartment',
    rent: '8800.00',
    deposit: '8800.00',
    availableFrom: '2026-12-20',
    bedrooms: 2,
    bathrooms: 2,
    furnished: true,
    petsAllowed: true,
    longitude: -98.3032,
    latitude: 19.0281,
  },
  {
    key: 'cholula-centro',
    landlord: 'mateo',
    city: 'cholula-sp',
    zoneSlug: 'cholula-de-rivadabia-centro',
    title: 'Recámara cerca del centro de Cholula',
    description: 'Recámara en casa compartida, a diez minutos de la pirámide.',
    type: 'room',
    rent: '4800.00',
    deposit: '2400.00',
    availableFrom: '2027-01-05',
    bedrooms: 1,
    bathrooms: 1,
    furnished: true,
    petsAllowed: true,
    longitude: -98.3064,
    latitude: 19.0372,
  },
  {
    key: 'monterrey-centro',
    landlord: 'fernanda',
    city: 'monterrey',
    zoneSlug: 'centro',
    title: 'Departamento en el centro de Monterrey',
    description: 'Departamento con elevador, seguridad 24/7 y cocina equipada.',
    type: 'apartment',
    rent: '11000.00',
    deposit: '11000.00',
    availableFrom: '2026-12-01',
    bedrooms: 2,
    bathrooms: 2,
    furnished: true,
    petsAllowed: false,
    longitude: -100.3161,
    latitude: 25.6712,
  },
  {
    key: 'monterrey-san-pedro',
    landlord: 'raul',
    city: 'monterrey',
    zoneSlug: 'barrio-san-pedro',
    title: 'Recámara en Barrio San Pedro',
    description: 'Recámara con escritorio y aire acondicionado.',
    type: 'room',
    rent: '6000.00',
    deposit: '3000.00',
    availableFrom: '2027-01-10',
    bedrooms: 1,
    bathrooms: 1,
    furnished: true,
    petsAllowed: false,
    longitude: -100.3892,
    latitude: 25.6513,
  },
  {
    key: 'guadalajara-centro',
    landlord: 'camila',
    city: 'guadalajara',
    zoneSlug: 'guadalajara-centro',
    title: 'Departamento céntrico en Guadalajara',
    description: 'Departamento con balcón, refrigerador y estacionamiento.',
    type: 'apartment',
    rent: '10500.00',
    deposit: '10500.00',
    availableFrom: '2026-12-18',
    bedrooms: 2,
    bathrooms: 2,
    furnished: true,
    petsAllowed: true,
    longitude: -103.3504,
    latitude: 20.6731,
  },
  {
    key: 'guadalajara-chapalita',
    landlord: 'emiliano',
    city: 'guadalajara',
    zoneSlug: 'chapalita',
    title: 'Recámara en Chapalita',
    description: 'Recámara en zona tranquila y arbolada.',
    type: 'room',
    rent: '5500.00',
    deposit: '2750.00',
    availableFrom: '2027-01-20',
    bedrooms: 1,
    bathrooms: 1,
    furnished: false,
    petsAllowed: true,
    longitude: -103.4061,
    latitude: 20.6482,
  },
];

const INTERESTS: readonly InterestDefinition[] = [
  { key: 'sofia-diego', from: 'sofia', to: 'diego', action: 'interested' },
  { key: 'diego-sofia', from: 'diego', to: 'sofia', action: 'interested' },
  { key: 'ana-luis', from: 'ana', to: 'luis', action: 'interested' },
  { key: 'valeria-mateo', from: 'valeria', to: 'mateo', action: 'dismissed' },
  { key: 'fernanda-raul', from: 'fernanda', to: 'raul', action: 'interested' },
  { key: 'lucia-diego', from: 'lucia', to: 'diego', action: 'interested' },
];

const MATCHES: readonly MatchDefinition[] = [
  {
    key: 'sofia-diego',
    first: 'sofia',
    second: 'diego',
    status: 'active',
    hoursAgo: 72,
  },
  {
    key: 'camila-emiliano',
    first: 'camila',
    second: 'emiliano',
    status: 'unmatched',
    hoursAgo: 120,
  },
];

const CONVERSATIONS: readonly ConversationDefinition[] = [
  {
    key: 'sofia-diego',
    kind: 'roommate',
    match: 'sofia-diego',
    first: 'sofia',
    second: 'diego',
    status: 'active',
  },
  {
    key: 'camila-emiliano',
    kind: 'roommate',
    match: 'camila-emiliano',
    first: 'camila',
    second: 'emiliano',
    status: 'closed',
    closedReason: 'blocked',
  },
  {
    key: 'rental-cdmx',
    kind: 'rental',
    property: 'cdmx-roma',
    initiator: 'luis',
    first: 'luis',
    second: 'ana',
    status: 'active',
  },
];

const MESSAGES: readonly MessageDefinition[] = [
  {
    key: 'sd-1',
    conversation: 'sofia-diego',
    sender: 'sofia',
    body: '¡Hola Diego! Vi que también buscas roomie en Angelópolis.',
    hoursAgo: 70,
    delivered: true,
  },
  {
    key: 'sd-2',
    conversation: 'sofia-diego',
    sender: 'diego',
    body: 'Hola Sofía, sí. ¿Qué presupuesto estás manejando?',
    hoursAgo: 69,
    delivered: true,
    read: true,
  },
  {
    key: 'sd-3',
    conversation: 'sofia-diego',
    sender: 'sofia',
    body: 'Estoy buscando hasta $8,000. ¿Te gustaría ver el departamento?',
    hoursAgo: 2,
  },
  {
    key: 'ce-1',
    conversation: 'camila-emiliano',
    sender: 'emiliano',
    body: 'Hola Camila, ¿sigues buscando roomie?',
    hoursAgo: 118,
    delivered: true,
  },
  {
    key: 'ce-2',
    conversation: 'camila-emiliano',
    sender: 'camila',
    body: 'Sí, pero prefiero alguien que no fume.',
    hoursAgo: 117,
    delivered: true,
    read: true,
  },
  {
    key: 'rent-1',
    conversation: 'rental-cdmx',
    sender: 'luis',
    body: 'Buenas tardes, ¿el departamento sigue disponible?',
    hoursAgo: 26,
    delivered: true,
  },
  {
    key: 'rent-2',
    conversation: 'rental-cdmx',
    sender: 'ana',
    body: 'Buenas tardes, sí. Está disponible desde el 1 de diciembre.',
    hoursAgo: 25,
    delivered: true,
    read: true,
  },
];

const BLOCKS: readonly BlockDefinition[] = [
  { blocker: 'camila', blocked: 'emiliano' },
];

const REPORTS: readonly ReportDefinition[] = [
  {
    key: 'camila-emiliano',
    reporter: 'camila',
    targetType: 'user',
    targetUser: 'emiliano',
    reason: 'harassment',
    comment: 'Insistió en contactarme fuera de la app después del bloqueo.',
    evidence: true,
  },
  {
    key: 'luis-property',
    reporter: 'luis',
    targetType: 'property',
    targetProperty: 'cdmx-roma',
    reason: 'duplicate',
    comment: 'El mismo anuncio aparece con otro título y precio distinto.',
  },
  {
    key: 'camila-message',
    reporter: 'camila',
    targetType: 'message',
    targetMessage: 'ce-1',
    reason: 'inappropriate_content',
    comment: 'Mensaje recibido antes de bloquear al usuario.',
  },
];

function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * 60 * 60 * 1000);
}

function pairIds(firstId: string, secondId: string): [string, string] {
  return firstId < secondId
    ? [firstId, secondId]
    : [secondId, firstId];
}

/** Idempotent demo data for chat, matching and safety. */
export async function seedDemo(dataSource: DataSource): Promise<DemoSeedResult> {
  const passwordHash = await bcrypt.hash('Demo123!', 10);
  const cityRepository = dataSource.getRepository(City);
  const zoneRepository = dataSource.getRepository(Zone);

  const cities = new Map<string, { id: string; name: string }>();
  for (const definition of CITIES) {
    const city = await cityRepository.findOneBy({
      name: definition.name,
      stateName: definition.stateName,
    });
    if (!city) {
      throw new Error(
        `Falta la ciudad "${definition.name}". Ejecuta primero npm run seed -- cities`,
      );
    }
    cities.set(definition.key, { id: city.id, name: city.name });
  }

  const zones = new Map<string, string>();
  for (const definition of CITIES) {
    for (const slug of new Set(
      [
        ...USERS.filter((user) => user.city === definition.key).flatMap(
          (user) => user.zoneSlugs,
        ),
        ...PROPERTIES.filter(
          (property) => property.city === definition.key,
        ).map((property) => property.zoneSlug),
      ],
    )) {
      const zone = await zoneRepository.findOneBy({
        cityId: cities.get(definition.key)?.id,
        slug,
      });
      if (!zone) {
        throw new Error(
          `Falta la zona "${slug}" en ${definition.name}. Ejecuta primero npm run seed -- zones`,
        );
      }
      zones.set(cityKey(definition.stateName, definition.name) + slug, zone.id);
    }
  }

  const amenityRows = await dataSource.query<Array<{ code: string; id: string }>>(
    'SELECT code, id::text AS id FROM amenities',
  );
  const amenityIds = new Map(amenityRows.map((row) => [row.code, row.id]));
  const requiredAmenities = [
    'internet',
    'estacionamiento',
    'amueblado',
    'cocina_equipada',
    'refrigerador',
    'mascotas_permitidas',
    'seguridad_24_7',
    'aire_acondicionado',
  ];
  for (const code of requiredAmenities) {
    if (!amenityIds.has(code)) {
      throw new Error(
        `Falta la amenidad "${code}". Ejecuta primero npm run seed -- amenities`,
      );
    }
  }

  const userIds = new Map<string, string>();
  for (const user of USERS) {
    const rows = await dataSource.query<Array<{ id: string }>>(
      `
        INSERT INTO users (
          id, email, password_hash, email_verified_at, status, active_mode,
          identity_status, identity_verified_at, landlord_enabled_at
        )
        VALUES (
          $1, $2, $3, now(), 'active', $4, 'verified', now(), $5
        )
        ON CONFLICT (email) DO UPDATE SET
          password_hash = EXCLUDED.password_hash,
          email_verified_at = now(),
          status = 'active',
          identity_status = 'verified',
          identity_verified_at = now(),
          landlord_enabled_at = COALESCE(
            users.landlord_enabled_at, EXCLUDED.landlord_enabled_at
          )
        RETURNING id::text AS id
      `,
      [
        stableUuid(`demo:user:${user.key}`),
        user.email,
        passwordHash,
        user.landlord ? 'landlord' : 'seeker',
        user.landlord ? hoursAgo(240) : null,
      ],
    );
    const userId = rows[0].id;
    userIds.set(user.key, userId);

    for (const documentType of ['terms', 'privacy'] as const) {
      await dataSource.query(
        `
          INSERT INTO legal_acceptances (
            id, user_id, document_type, document_version, adult_declared
          )
          VALUES ($1, $2, $3, '2026-01', true)
          ON CONFLICT (user_id, document_type, document_version) DO NOTHING
        `,
        [
          stableUuid(`demo:legal:${user.key}:${documentType}`),
          userId,
          documentType,
        ],
      );
    }

    const photoRows = await dataSource.query<Array<{ id: string }>>(
      `
        INSERT INTO media_assets (
          id, owner_user_id, kind, storage_key, mime_type, size_bytes,
          moderation_status
        )
        VALUES (
          $1, $2, 'profile_photo', $3, 'image/jpeg', 20480, 'approved'
        )
        ON CONFLICT (storage_key) DO UPDATE SET
          owner_user_id = EXCLUDED.owner_user_id,
          moderation_status = 'approved',
          deleted_at = NULL
        RETURNING id::text AS id
      `,
      [
        stableUuid(`demo:asset:profile:${user.key}`),
        userId,
        `seeds/demo/profiles/${user.key}.jpg`,
      ],
    );
    const photoAssetId = photoRows[0].id;
    const city = cities.get(user.city);
    if (!city) throw new Error(`Missing city ${user.city}`);

    await dataSource.query(
      `
        INSERT INTO profiles (
          user_id, first_name, last_name, birth_date, gender, bio, occupation,
          contact_phone, photo_asset_id, looking_for, city_id, completeness_pct
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 100)
        ON CONFLICT (user_id) DO UPDATE SET
          first_name = EXCLUDED.first_name,
          last_name = EXCLUDED.last_name,
          birth_date = EXCLUDED.birth_date,
          gender = EXCLUDED.gender,
          bio = EXCLUDED.bio,
          occupation = EXCLUDED.occupation,
          contact_phone = EXCLUDED.contact_phone,
          photo_asset_id = EXCLUDED.photo_asset_id,
          looking_for = EXCLUDED.looking_for,
          city_id = EXCLUDED.city_id,
          completeness_pct = 100
      `,
      [
        userId,
        user.firstName,
        user.lastName.trim(),
        user.birthDate,
        user.gender,
        user.bio,
        user.occupation,
        user.phone,
        photoAssetId,
        user.lookingFor,
        city.id,
      ],
    );

    await dataSource.query(
      `
        INSERT INTO lifestyle_profiles (
          user_id, cleanliness_level, smokes, has_pets, noise_level,
          visits_frequency, sleep_schedule, work_schedule, cohabitation_type
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (user_id) DO UPDATE SET
          cleanliness_level = EXCLUDED.cleanliness_level,
          smokes = EXCLUDED.smokes,
          has_pets = EXCLUDED.has_pets,
          noise_level = EXCLUDED.noise_level,
          visits_frequency = EXCLUDED.visits_frequency,
          sleep_schedule = EXCLUDED.sleep_schedule,
          work_schedule = EXCLUDED.work_schedule,
          cohabitation_type = EXCLUDED.cohabitation_type
      `,
      [
        userId,
        user.cleanliness,
        user.smokes,
        user.pets,
        user.noise,
        user.visits,
        user.sleep,
        user.work,
        user.cohabitation,
      ],
    );

    await dataSource.query(
      `
        INSERT INTO roommate_preferences (
          user_id, smoking_policy, pets_policy, max_noise_level,
          max_visits_frequency, min_cleanliness_level, min_age, max_age,
          exclusive_criteria
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (user_id) DO UPDATE SET
          smoking_policy = EXCLUDED.smoking_policy,
          pets_policy = EXCLUDED.pets_policy,
          max_noise_level = EXCLUDED.max_noise_level,
          max_visits_frequency = EXCLUDED.max_visits_frequency,
          min_cleanliness_level = EXCLUDED.min_cleanliness_level,
          min_age = EXCLUDED.min_age,
          max_age = EXCLUDED.max_age,
          exclusive_criteria = EXCLUDED.exclusive_criteria
      `,
      [
        userId,
        user.smokingPolicy,
        user.petsPolicy,
        Math.max(2, user.noise),
        user.visits,
        3,
        user.minAge,
        user.maxAge,
        user.smokes ? ['smoking'] : [],
      ],
    );

    await dataSource.query(
      `
        INSERT INTO housing_preferences (
          user_id, property_type, budget_min, budget_max, move_in_date,
          requires_furnished, requires_pets_allowed
        )
        VALUES ($1, 'any', $2, $3, $4, true, $5)
        ON CONFLICT (user_id) DO UPDATE SET
          property_type = EXCLUDED.property_type,
          budget_min = EXCLUDED.budget_min,
          budget_max = EXCLUDED.budget_max,
          move_in_date = EXCLUDED.move_in_date,
          requires_furnished = EXCLUDED.requires_furnished,
          requires_pets_allowed = EXCLUDED.requires_pets_allowed
      `,
      [userId, user.budgetMin, user.budgetMax, user.moveInDate, user.pets],
    );

    const cityDefinition = CITIES.find((item) => item.key === user.city);
    if (!cityDefinition) throw new Error(`Missing city definition ${user.city}`);
    await dataSource.query(
      'DELETE FROM user_preferred_zones WHERE user_id = $1',
      [userId],
    );
    for (const slug of user.zoneSlugs) {
      const zoneId = zones.get(
        cityKey(cityDefinition.stateName, cityDefinition.name) + slug,
      );
      if (!zoneId) throw new Error(`Missing zone ${slug}`);
      await dataSource.query(
        `
          INSERT INTO user_preferred_zones (user_id, zone_id)
          VALUES ($1, $2)
          ON CONFLICT (user_id, zone_id) DO NOTHING
        `,
        [userId, zoneId],
      );
    }

    await dataSource.query(
      `
        INSERT INTO privacy_settings (
          user_id, profile_visibility, show_exact_age, show_occupation,
          show_photo, appear_in_search, show_housing_preferences
        )
        VALUES ($1, 'everyone', true, true, true, true, true)
        ON CONFLICT (user_id) DO UPDATE SET
          profile_visibility = 'everyone',
          show_exact_age = true,
          show_occupation = true,
          show_photo = true,
          appear_in_search = true,
          show_housing_preferences = true
      `,
      [userId],
    );
  }

  for (const user of USERS) {
    const userId = userIds.get(user.key);
    if (!userId) throw new Error(`Missing user ${user.key}`);
    await dataSource.query(
      'DELETE FROM housing_preference_amenities WHERE user_id = $1',
      [userId],
    );
    for (const code of ['internet', 'amueblado', 'refrigerador']) {
      await dataSource.query(
        `
          INSERT INTO housing_preference_amenities (user_id, amenity_id)
          VALUES ($1, $2)
          ON CONFLICT (user_id, amenity_id) DO NOTHING
        `,
        [userId, amenityIds.get(code)],
      );
    }
  }

  const propertyIds = new Map<string, string>();
  for (const property of PROPERTIES) {
    const landlordId = userIds.get(property.landlord);
    const city = cities.get(property.city);
    if (!landlordId || !city) {
      throw new Error(`Invalid property owner/city: ${property.key}`);
    }
    const cityDefinition = CITIES.find((item) => item.key === property.city);
    if (!cityDefinition) throw new Error(`Missing city ${property.city}`);
    const zoneId = zones.get(
      cityKey(cityDefinition.stateName, cityDefinition.name) +
        property.zoneSlug,
    );
    if (!zoneId) throw new Error(`Missing zone ${property.zoneSlug}`);

    const propertyId = stableUuid(`demo:property:${property.key}`);
    propertyIds.set(property.key, propertyId);

    await dataSource.query(
      `
        INSERT INTO properties (
          id, landlord_id, title, description, property_type, city_id, zone_id,
          address_exact, location_exact, location_public, rent_amount,
          deposit_amount, available_from, bedrooms, bathrooms, furnished,
          pets_allowed, status, published_at, reviewed_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
          $16, $17, 'active', now(), now()
        )
        ON CONFLICT (id) DO UPDATE SET
          landlord_id = EXCLUDED.landlord_id,
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          property_type = EXCLUDED.property_type,
          city_id = EXCLUDED.city_id,
          zone_id = EXCLUDED.zone_id,
          address_exact = EXCLUDED.address_exact,
          location_exact = EXCLUDED.location_exact,
          location_public = EXCLUDED.location_public,
          rent_amount = EXCLUDED.rent_amount,
          deposit_amount = EXCLUDED.deposit_amount,
          available_from = EXCLUDED.available_from,
          bedrooms = EXCLUDED.bedrooms,
          bathrooms = EXCLUDED.bathrooms,
          furnished = EXCLUDED.furnished,
          pets_allowed = EXCLUDED.pets_allowed,
          status = 'active',
          published_at = now(),
          deleted_at = NULL
      `,
      [
        propertyId,
        landlordId,
        property.title,
        property.description,
        property.type,
        city.id,
        zoneId,
        'Calle de ejemplo 123, Centro',
        `(${property.longitude},${property.latitude})`,
        `(${property.longitude},${property.latitude})`,
        property.rent,
        property.deposit,
        property.availableFrom,
        property.bedrooms,
        property.bathrooms,
        property.furnished,
        property.petsAllowed,
      ],
    );

    const photoRows = await dataSource.query<Array<{ id: string }>>(
      `
        INSERT INTO media_assets (
          id, owner_user_id, kind, storage_key, mime_type, size_bytes,
          moderation_status
        )
        VALUES (
          $1, $2, 'property_photo', $3, 'image/jpeg', 40960, 'approved'
        )
        ON CONFLICT (storage_key) DO UPDATE SET
          owner_user_id = EXCLUDED.owner_user_id,
          moderation_status = 'approved',
          deleted_at = NULL
        RETURNING id::text AS id
      `,
      [
        stableUuid(`demo:asset:property:${property.key}`),
        landlordId,
        `seeds/demo/properties/${property.key}-1.jpg`,
      ],
    );

    await dataSource.query(
      `
        INSERT INTO property_photos (id, property_id, asset_id, position, is_cover)
        VALUES ($1, $2, $3, 1, true)
        ON CONFLICT (id) DO UPDATE SET
          property_id = EXCLUDED.property_id,
          asset_id = EXCLUDED.asset_id,
          is_cover = true
      `,
      [
        stableUuid(`demo:property-photo:${property.key}`),
        propertyId,
        photoRows[0].id,
      ],
    );

    const propertyAmenities = [
      'agua',
      'luz',
      'internet',
      'estacionamiento',
      'cocina_equipada',
      'refrigerador',
    ];
    if (property.petsAllowed) propertyAmenities.push('mascotas_permitidas');
    if (property.furnished) propertyAmenities.push('amueblado');
    if (property.type === 'apartment') {
      propertyAmenities.push('seguridad_24_7', 'aire_acondicionado');
    }

    for (const code of propertyAmenities) {
      const amenityId = amenityIds.get(code);
      if (!amenityId) continue;
      await dataSource.query(
        `
          INSERT INTO property_amenities (property_id, amenity_id)
          VALUES ($1, $2)
          ON CONFLICT (property_id, amenity_id) DO NOTHING
        `,
        [propertyId, amenityId],
      );
    }
  }

  for (const interest of INTERESTS) {
    const fromUserId = userIds.get(interest.from);
    const toUserId = userIds.get(interest.to);
    if (!fromUserId || !toUserId) throw new Error('Invalid demo interest');
    await dataSource.query(
      `
        INSERT INTO user_interests (
          id, from_user_id, to_user_id, action, created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, now(), now())
        ON CONFLICT (from_user_id, to_user_id) DO UPDATE SET
          action = EXCLUDED.action,
          updated_at = now()
      `,
      [
        stableUuid(`demo:interest:${interest.key}`),
        fromUserId,
        toUserId,
        interest.action,
      ],
    );
  }

  const matchIds = new Map<string, string>();
  for (const match of MATCHES) {
    const firstId = userIds.get(match.first);
    const secondId = userIds.get(match.second);
    if (!firstId || !secondId) throw new Error('Invalid demo match');
    const [userAId, userBId] = pairIds(firstId, secondId);
    const matchId = stableUuid(`demo:match:${match.key}`);
    matchIds.set(match.key, matchId);

    await dataSource.query(
      `
        INSERT INTO matches (
          id, user_a_id, user_b_id, status, matched_at, unmatched_at
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (user_a_id, user_b_id) DO UPDATE SET
          status = EXCLUDED.status,
          unmatched_at = EXCLUDED.unmatched_at
      `,
      [
        matchId,
        userAId,
        userBId,
        match.status,
        hoursAgo(match.hoursAgo),
        match.status === 'unmatched' ? hoursAgo(24) : null,
      ],
    );
  }

  const conversationIds = new Map<string, string>();
  for (const conversation of CONVERSATIONS) {
    const conversationId = stableUuid(
      `demo:conversation:${conversation.key}`,
    );
    conversationIds.set(conversation.key, conversationId);
    const matchId = conversation.match
      ? matchIds.get(conversation.match)
      : null;
    const propertyId = conversation.property
      ? propertyIds.get(conversation.property)
      : null;
    const initiatorId = conversation.initiator
      ? userIds.get(conversation.initiator)
      : null;

    await dataSource.query(
      `
        INSERT INTO conversations (
          id, kind, match_id, property_id, initiator_user_id, status,
          closed_reason
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          closed_reason = EXCLUDED.closed_reason
      `,
      [
        conversationId,
        conversation.kind,
        matchId,
        propertyId,
        initiatorId,
        conversation.status,
        conversation.closedReason ?? null,
      ],
    );

    for (const key of [conversation.first, conversation.second]) {
      const userId = userIds.get(key);
      if (!userId) throw new Error('Invalid demo participant');
      await dataSource.query(
        `
          INSERT INTO conversation_participants (
            conversation_id, user_id, last_read_at
          )
          VALUES ($1, $2, NULL)
          ON CONFLICT (conversation_id, user_id) DO NOTHING
        `,
        [conversationId, userId],
      );
    }
  }

  const messageIds = new Map<string, string>();
  for (const message of MESSAGES) {
    const conversationId = conversationIds.get(message.conversation);
    const senderId = userIds.get(message.sender);
    if (!conversationId || !senderId) throw new Error('Invalid demo message');

    const messageId = stableUuid(`demo:message:${message.key}`);
    const clientMessageId = stableUuid(`demo:client-message:${message.key}`);
    messageIds.set(message.key, messageId);
    const sentAt = hoursAgo(message.hoursAgo);

    await dataSource.query(
      `
        INSERT INTO messages (
          id, conversation_id, sender_id, client_message_id, body,
          delivered_at, read_at, created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (conversation_id, sender_id, client_message_id) DO NOTHING
      `,
      [
        messageId,
        conversationId,
        senderId,
        clientMessageId,
        message.body,
        message.delivered ? sentAt : null,
        message.read ? sentAt : null,
        sentAt,
      ],
    );
  }

  for (const conversation of CONVERSATIONS) {
    const conversationId = conversationIds.get(conversation.key);
    if (!conversationId) continue;
    await dataSource.query(
      `
        UPDATE conversations c
        SET last_message_at = (
          SELECT MAX(m.created_at) FROM messages m
          WHERE m.conversation_id = c.id
        )
        WHERE c.id = $1
      `,
      [conversationId],
    );
  }

  for (const block of BLOCKS) {
    const blockerId = userIds.get(block.blocker);
    const blockedId = userIds.get(block.blocked);
    if (!blockerId || !blockedId) throw new Error('Invalid demo block');
    await dataSource.query(
      `
        INSERT INTO user_blocks (blocker_id, blocked_id, created_at)
        VALUES ($1, $2, $3)
        ON CONFLICT (blocker_id, blocked_id) DO NOTHING
      `,
      [blockerId, blockedId, hoursAgo(20)],
    );
  }

  for (const report of REPORTS) {
    const reporterId = userIds.get(report.reporter);
    if (!reporterId) throw new Error('Invalid demo report');

    let evidenceAssetId: string | null = null;
    if (report.evidence) {
      const rows = await dataSource.query<Array<{ id: string }>>(
        `
          INSERT INTO media_assets (
            id, owner_user_id, kind, storage_key, mime_type, size_bytes,
            moderation_status
          )
          VALUES ($1, $2, 'report_evidence', $3, 'image/png', 8192, 'approved')
          ON CONFLICT (storage_key) DO UPDATE SET
            owner_user_id = EXCLUDED.owner_user_id,
            deleted_at = NULL
          RETURNING id::text AS id
        `,
        [
          stableUuid(`demo:asset:evidence:${report.key}`),
          reporterId,
          `seeds/demo/evidence/${report.key}.png`,
        ],
      );
      evidenceAssetId = rows[0].id;
    }

    await dataSource.query(
      `
        INSERT INTO reports (
          id, reporter_id, target_type, target_user_id, target_property_id,
          target_message_id, reason, comment, evidence_asset_id, status,
          created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'open', $10)
        ON CONFLICT (id) DO UPDATE SET
          reason = EXCLUDED.reason,
          comment = EXCLUDED.comment,
          evidence_asset_id = EXCLUDED.evidence_asset_id
      `,
      [
        stableUuid(`demo:report:${report.key}`),
        reporterId,
        report.targetType,
        report.targetUser ? userIds.get(report.targetUser) ?? null : null,
        report.targetProperty
          ? propertyIds.get(report.targetProperty) ?? null
          : null,
        report.targetMessage
          ? messageIds.get(report.targetMessage) ?? null
          : null,
        report.reason,
        report.comment,
        evidenceAssetId,
        hoursAgo(18),
      ],
    );
  }

  return {
    users: USERS.length,
    properties: PROPERTIES.length,
    interests: INTERESTS.length,
    matches: MATCHES.length,
    conversations: CONVERSATIONS.length,
    messages: MESSAGES.length,
    blocks: BLOCKS.length,
    reports: REPORTS.length,
  };
}
