import { AppDataSource } from '../data-source.js';
import { seedAmenities } from './amenities.seed.js';
import { loadCities, seedCities } from './cities.seed.js';
import { seedDemo } from './demo.seed.js';
import { loadZones, seedZones } from './zones.seed.js';

type SeedTarget = 'cities' | 'zones' | 'amenities' | 'demo' | 'all';

function resolveTarget(args: readonly string[]): SeedTarget {
  const targets = args.filter((arg) => !arg.startsWith('-'));

  if (targets.length === 0) {
    return 'all';
  }

  if (
    targets.length === 1 &&
    (targets[0] === 'cities' ||
      targets[0] === 'zones' ||
      targets[0] === 'amenities' ||
      targets[0] === 'demo' ||
      targets[0] === 'all')
  ) {
    return targets[0];
  }

  console.error('Uso: npm run seed -- [cities|zones|amenities|demo|all]');
  process.exit(1);
}

async function main(): Promise<void> {
  const target = resolveTarget(process.argv.slice(2));

  await AppDataSource.initialize();

  try {
    const withCatalog = target === 'all' || target === 'demo';

    if (target === 'cities' || withCatalog) {
      const cities = await loadCities();
      const result = await seedCities(AppDataSource, cities);

      console.log(
        `Ciudades: ${result.total} en total, ${result.created} nuevas, ` +
          `${result.existing} ya existentes.`,
      );
    }

    if (target === 'zones' || withCatalog) {
      const zones = await loadZones();
      const result = await seedZones(AppDataSource, zones);

      console.log(
        `Zonas: ${result.seeded} de ${result.total} cargadas, ` +
          `${result.skipped} omitidas (ciudad inexistente o slug duplicado).`,
      );
    }

    if (target === 'amenities' || withCatalog) {
      const result = await seedAmenities(AppDataSource);

      console.log(
        `Amenidades: ${result.total} en total, ${result.created} nuevas, ` +
          `${result.updated} actualizadas, ${result.removed} obsoletas eliminadas.`,
      );
    }

    if (target === 'demo' || target === 'all') {
      const result = await seedDemo(AppDataSource);

      console.log(
        `Demo: ${result.users} usuarios, ${result.properties} propiedades, ` +
          `${result.interests} intereses, ${result.matches} matches, ` +
          `${result.conversations} conversaciones, ${result.messages} mensajes, ` +
          `${result.blocks} bloqueos y ${result.reports} reportes.`,
      );
      console.log('Contraseña demo para todos los usuarios: Demo123!');
    }
  } finally {
    await AppDataSource.destroy();
  }

  console.log('Seed completado.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
