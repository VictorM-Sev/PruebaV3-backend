/* eslint-disable */
/**
 * Datos de prueba con forma real.
 *
 * No son datos históricos de Firebase: eso se descartó (ADR 0003).
 * Sirven para que el equipo construya y pruebe el flujo completo
 * (solicitud -> revisión -> emisión -> verificación) sin esperar a nadie.
 *
 * Es idempotente: se puede correr varias veces sin duplicar.
 */
const { PrismaClient } = require("@prisma/client");

const DEFAULT_ROLES = require("./default-roles.json");

const prisma = new PrismaClient();

const CAMPUS = [
  { code: "STG", name: "Campus Santiago" },
  { code: "SDQ", name: "Campus Santo Domingo" },
];

const AREAS = [
  { code: "EDU", name: "Area de Educacion", campus: "STG" },
  { code: "SAL", name: "Area de Ciencias de la Salud", campus: "STG" },
  { code: "TEC", name: "Area de Tecnologia", campus: "SDQ" },
];

const PROGRAMAS = [
  { code: "CAP-EDU-01", name: "Curso de Actualizacion Pedagogica", kind: "CAP", hours: 120, area: "EDU" },
  { code: "PROF-SAL-01", name: "Profundizacion en Enfermeria Comunitaria", kind: "PROFUNDO", hours: 180, area: "SAL" },
  { code: "TEC-DEV-01", name: "Diplomado en Desarrollo de Software", kind: "DIPLOMADO", hours: 150, area: "TEC" },
];

const TIPOS = [
  { code: "CAP", name: "Certificado de Actualizacion Pedagogica" },
  { code: "PROFUNDO", name: "Certificado de Profundizacion" },
  { code: "DIPLOMADO", name: "Certificado de Diplomado" },
];

const PARTICIPANTES = [
  ["Maria", "Peralta Jimenez", "402-1234567-8", "CAP-EDU-01"],
  ["Jose", "Ramirez Ovalles", "001-7654321-0", "CAP-EDU-01"],
  ["Ana", "Castillo Ventura", "031-9876543-2", "CAP-EDU-01"],
  ["Luis", "Mejia Santos", "402-1112223-4", "CAP-EDU-01"],
  ["Carmen", "Reyes Paulino", "001-5556667-8", "CAP-EDU-01"],
  ["Pedro", "Nunez Almonte", "031-1213141-5", "PROF-SAL-01"],
  ["Rosa", "Hernandez Batista", "402-9998887-6", "PROF-SAL-01"],
  ["Juan", "Vasquez Perdomo", "001-4443332-1", "PROF-SAL-01"],
  ["Elena", "Gomez Familia", "031-7776665-4", "PROF-SAL-01"],
  ["Carlos", "Fernandez Urena", "402-3332221-0", "PROF-SAL-01"],
  ["Laura", "Martinez Segura", "001-2221110-9", "TEC-DEV-01"],
  ["Miguel", "Santos Cabrera", "031-0009998-7", "TEC-DEV-01"],
  ["Dulce", "Ortiz Reynoso", "402-8887776-5", "TEC-DEV-01"],
  ["Rafael", "Peguero Diaz", "001-6665554-3", "TEC-DEV-01"],
  ["Yamilet", "Cruz Mendez", "031-4443332-9", "TEC-DEV-01"],
  ["Andres", "Rosario Taveras", "402-1119998-6", "TEC-DEV-01"],
  ["Patricia", "Lopez Guzman", "001-8887776-4", "CAP-EDU-01"],
  ["Francisco", "Alberto Nunez", "031-5554443-2", "PROF-SAL-01"],
  ["Wendy", "Sosa Valdez", "402-7776665-1", "TEC-DEV-01"],
  ["Hector", "Medina Brito", "001-3332221-8", "CAP-EDU-01"],
];

// 15 certificados repartidos entre los estados reales del flujo
const ESTADOS = [
  "DRAFT", "DRAFT",
  "PENDING_REVIEW", "PENDING_REVIEW",
  "VERIFIED", "VERIFIED",
  "PENDING_SIGNATURE",
  "SIGNED", "SIGNED",
  "ISSUED", "ISSUED", "ISSUED",
  "AVAILABLE", "AVAILABLE",
  "REVOKED",
];

function token(n) {
  return require("crypto").randomBytes(24).toString("hex") + n.toString().padStart(8, "0");
}

async function main() {
  // roles: la migracion ya los crea; esto cubre las bases hechas con `db push`.
  // Si el rol existe no se toca, para no deshacer cambios del administrador.
  const roles = {};
  for (const { permissions, ...rol } of DEFAULT_ROLES) {
    roles[rol.code] = await prisma.role.upsert({
      where: { code: rol.code },
      update: {},
      create: { ...rol, permissions: { create: permissions.map((permission) => ({ permission })) } },
    });
  }

  // campus y areas
  const campusId = {};
  for (const c of CAMPUS) {
    const r = await prisma.campus.upsert({ where: { code: c.code }, update: {}, create: c });
    campusId[c.code] = r.id;
  }
  const areaId = {};
  for (const a of AREAS) {
    const existente = await prisma.academicArea.findFirst({ where: { code: a.code } });
    const r = existente || await prisma.academicArea.create({
      data: { code: a.code, name: a.name, campusId: campusId[a.campus] },
    });
    areaId[a.code] = r.id;
  }

  // tipos y programas
  const tipoId = {};
  for (const t of TIPOS) {
    const r = await prisma.certificateType.upsert({ where: { code: t.code }, update: {}, create: t });
    tipoId[t.code] = r.id;
  }
  const progId = {};
  for (const p of PROGRAMAS) {
    const r = await prisma.academicProgram.upsert({
      where: { code: p.code },
      update: {},
      create: { code: p.code, name: p.name, kind: p.kind, hours: p.hours, academicAreaId: areaId[p.area] },
    });
    progId[p.code] = r.id;
  }

  // usuarios internos (contrasena: Sigce2026!)
  const { hash } = require("@node-rs/argon2");
  const passwordHash = await hash("Sigce2026!");
  const usuarios = [
    ["admin@sigce.uapa.edu.do", "Administrador del Sistema", "ADMINISTRATOR"],
    ["coordinacion@sigce.uapa.edu.do", "Coordinacion Academica", "COORDINATOR"],
    ["verificador@sigce.uapa.edu.do", "Oficina de Verificacion", "VERIFIER"],
  ];
  for (const [email, fullName, rol] of usuarios) {
    const u = await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, fullName, passwordHash, status: "ACTIVE", mustChangePassword: false },
    });
    const ya = await prisma.userRole.findFirst({ where: { userId: u.id, roleId: roles[rol].id } });
    if (!ya) await prisma.userRole.create({ data: { userId: u.id, roleId: roles[rol].id } });
  }

  // plantillas
  const plantillas = [];
  for (const [code, nombre, prog, tipo] of [
    ["tpl-cap-2026", "Plantilla CAP 2026", "CAP-EDU-01", "CAP"],
    ["tpl-prof-2026", "Plantilla Profundizacion 2026", "PROF-SAL-01", "PROFUNDO"],
  ]) {
    const existente = await prisma.certificateTemplate.findFirst({ where: { name: nombre } });
    const r = existente || await prisma.certificateTemplate.create({
      data: {
        name: nombre, description: `Plantilla de prueba ${code}`, type: tipo,
        certificateTypeId: tipoId[tipo], programId: progId[prog], version: 1,
        // Antes del enum, el seed dejaba las plantillas activas (`is_active: true`).
        status: "ACTIVE",
        htmlContent: "<div class='cert'>{{participantName}} — {{programName}}</div>",
        cssStyles: ".cert{font-family:serif;text-align:center}",
      },
    });
    plantillas.push(r);
  }

  // participantes
  const parteId = [];
  for (const [firstName, lastName, cedula, prog] of PARTICIPANTES) {
    const email = `${firstName.toLowerCase()}.${lastName.split(" ")[0].toLowerCase()}@estudiante.uapa.edu.do`;
    const existente = await prisma.participant.findFirst({ where: { cedula } });
    const r = existente || await prisma.participant.create({
      data: {
        firstName, lastName, email, cedula,
        programId: progId[prog],
        programNameSnapshot: PROGRAMAS.find((p) => p.code === prog).name,
        campusId: campusId["STG"],
        campusNameSnapshot: "Campus Santiago",
      },
    });
    parteId.push({ id: r.id, nombre: `${firstName} ${lastName}`, cedula, prog });
  }

  // certificados
  let creados = 0;
  for (let i = 0; i < ESTADOS.length; i++) {
    const estado = ESTADOS[i];
    const p = parteId[i % parteId.length];
    const folio = `SIGCE-2026-${String(i + 1).padStart(5, "0")}`;
    const ya = await prisma.certificate.findUnique({ where: { folio } });
    if (ya) continue;
    const programa = PROGRAMAS.find((x) => x.code === p.prog);
    await prisma.certificate.create({
      data: {
        folio,
        participantId: p.id,
        participantNameSnapshot: p.nombre,
        participantEmailSnapshot: null,
        cedulaSnapshot: p.cedula,
        type: programa.kind,
        status: estado,
        programId: progId[p.prog],
        programNameSnapshot: programa.name,
        programCodeSnapshot: programa.code,
        campusId: campusId["STG"],
        campusNameSnapshot: "Campus Santiago",
        certificateTypeId: tipoId[programa.kind],
        templateId: plantillas[0].id,
        issueDate: new Date("2026-11-20"),
        verificationToken: token(i),
        issuedAt: ["ISSUED", "AVAILABLE", "REVOKED"].includes(estado) ? new Date("2026-11-21") : null,
        revokedAt: estado === "REVOKED" ? new Date("2026-11-25") : null,
        revokeReason: estado === "REVOKED" ? "Error en el nombre del participante (dato de prueba)" : null,
        events: {
          create: { fromStatus: null, toStatus: estado, comment: "Carga inicial de datos de prueba" },
        },
      },
    });
    creados++;
  }

  const total = {
    campus: await prisma.campus.count(),
    areas: await prisma.academicArea.count(),
    programas: await prisma.academicProgram.count(),
    tipos: await prisma.certificateType.count(),
    usuarios: await prisma.user.count(),
    participantes: await prisma.participant.count(),
    plantillas: await prisma.certificateTemplate.count(),
    certificados: await prisma.certificate.count(),
    eventos: await prisma.certificateEvent.count(),
  };
  console.log("SEED OK", JSON.stringify(total));
  console.log("certificados nuevos en esta corrida:", creados);
}

main()
  .catch((e) => { console.error("SEED FALLO:", e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
