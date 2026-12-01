import { randomBytes } from "node:crypto";
import express from "express";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BASELINE_EXAM_ROWS } from "@clinic/schemas";
import { encrypt, resetKeyCache } from "../../lib/fieldCrypto.js";
import { createEncounterRouter } from "../../encounters/encounter.routes.js";
import { createFakeDb } from "../../encounters/__tests__/fakeDb.js";
import { createFindingRouter } from "../results.routes.js";

/**
 * The examination list is maintained by the Doctor (SRS 4.2), so it changes
 * while records that were written against it still exist. This file pins down
 * the promise that makes that safe: every finding carries the version of the
 * list it was recorded under, and that version is what its rules are read from
 * afterwards.
 *
 * Without this, editing the list would silently rewrite the meaning of past
 * measurements.
 */

beforeAll(() => {
  process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.BLIND_INDEX_KEY = randomBytes(32).toString("base64");
  resetKeyCache();
});

type SessionUser = { userId: string; role: "DOCTOR" | "SECRETARY"; activeClinicId: string };
const doctor: SessionUser = { userId: "user_doc", role: "DOCTOR", activeClinicId: "clinic_happy" };

function appFor(db: ReturnType<typeof createFakeDb>, user: SessionUser) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as { session: unknown }).session = { user };
    next();
  });
  app.use("/api/encounters", createEncounterRouter(db));
  app.use("/api/encounters/:encounterId/findings", createFindingRouter(db));
  return app;
}

let db: ReturnType<typeof createFakeDb>;
let doc: express.Express;

beforeEach(() => {
  db = createFakeDb();
  doc = appFor(db, doctor);
  db.user.rows.push({ id: "user_doc", role: "DOCTOR", status: "ACTIVE" });
  db.patient.rows.push({ id: "pat_maria", voidedAt: null });
});

/** Put a published list in the table, as the maintenance screen would. */
function publish(version: number, rows: unknown) {
  (db.clinicalLookup as unknown as { rows: Record<string, unknown>[] }).rows.push({
    id: `lookup_${version}`,
    kind: "EXAM_FIELD",
    version,
    data: rows,
    approvedById: "user_doc",
  });
}

const startVisit = async () =>
  (await request(doc).post("/api/encounters").send({ patientId: "pat_maria", type: "FOLLOW_UP" })).body.id as string;

const addFinding = (id: string, body: object) => request(doc).post(`/api/encounters/${id}/findings`).send(body);

const sign = async (id: string) => {
  await request(doc).put(`/api/encounters/${id}/note`).send({ assessment: "Stable" });
  await request(doc).post(`/api/encounters/${id}/note/sign`).send({ version: 1 });
};

const anteriorChamber = { key: "ANTERIOR_CHAMBER", label: "Anterior chamber", units: [], numeric: false, allowsOU: false };

describe("a finding is stamped with the list version in force", () => {
  it("uses version 1, the bundled baseline, while nothing has been published", async () => {
    const visit = await startVisit();

    const res = await addFinding(visit, { eye: "OD", fieldName: "IOP", valueText: "14", unit: "mmHg" });

    expect(res.status).toBe(201);
    expect(res.body.lookupVersion).toBe(1);
  });

  it("uses the published version once the Doctor has edited the list", async () => {
    publish(2, [...BASELINE_EXAM_ROWS, anteriorChamber]);
    const visit = await startVisit();

    const res = await addFinding(visit, { eye: "OD", fieldName: "IOP", valueText: "14", unit: "mmHg" });

    expect(res.status).toBe(201);
    expect(res.body.lookupVersion).toBe(2);
  });
});

describe("a row the Doctor added behaves like a built-in one", () => {
  it("is refused before it is published, because the list does not have it", async () => {
    const visit = await startVisit();

    // Unknown fields are still recordable, but only per eye and with no unit.
    const res = await addFinding(visit, { eye: "OU", fieldName: "ANTERIOR_CHAMBER", valueText: "Quiet" });

    expect(res.status).toBe(400);
  });

  it("is accepted after it is published, and labelled with the name she gave it", async () => {
    publish(2, [...BASELINE_EXAM_ROWS, anteriorChamber]);
    const visit = await startVisit();

    const res = await addFinding(visit, { eye: "OD", fieldName: "ANTERIOR_CHAMBER", valueText: "Quiet" });

    expect(res.status).toBe(201);
    expect(res.body.label).toBe("Anterior chamber");
    expect(res.body.lookupVersion).toBe(2);
  });

  it("takes no unit when the Doctor gave it none", async () => {
    publish(2, [...BASELINE_EXAM_ROWS, anteriorChamber]);
    const visit = await startVisit();

    const res = await addFinding(visit, {
      eye: "OD", fieldName: "ANTERIOR_CHAMBER", valueText: "Quiet", unit: "mmHg",
    });

    expect(res.status).toBe(400);
  });
});

describe("editing the list does not rewrite what was already recorded", () => {
  it("amends an old finding against the units it was recorded under, not today's", async () => {
    const visit = await startVisit();
    const created = await addFinding(visit, { eye: "OD", fieldName: "IOP", valueText: "14", unit: "mmHg" });
    expect(created.body.lookupVersion).toBe(1);
    await sign(visit);

    // The Doctor later switches intraocular pressure to kPa. The finding above
    // was taken in mmHg and must stay correctable in mmHg.
    publish(2, BASELINE_EXAM_ROWS.map((r) => (r.key === "IOP" ? { ...r, units: ["kPa"] } : r)));

    const amended = await request(doc)
      .post(`/api/encounters/${visit}/findings/${created.body.id}/amendments`)
      .send({ valueText: "16", unit: "mmHg", amendmentReason: "Transcription error" });

    expect(amended.status).toBe(201);
    expect(amended.body.lookupVersion).toBe(1);
    expect(amended.body.valueText).toBe("16");
  });

  it("keeps showing a retired row by name, so an older visit still reads as words", async () => {
    // Only one version is published here on purpose: the fake's findFirst
    // ignores orderBy, so pushing two would return the older one and the test
    // would pass without exercising anything.
    publish(2, BASELINE_EXAM_ROWS);
    const visit = await startVisit();

    // A finding left behind by a version that had this row, written straight to
    // the table because the active list would no longer accept it.
    await db.examFinding.create({
      data: {
        patientId: "pat_maria",
        encounterId: visit,
        clinicId: "clinic_happy",
        eye: "OD",
        fieldName: "ANTERIOR_CHAMBER",
        // Stored encrypted, the same as the service writes it.
        valueText: encrypt("Quiet"),
        unit: null,
        measuredAt: new Date(),
        lookupVersion: 1,
        recordedById: "user_doc",
      },
    });

    const res = await request(doc).get(`/api/encounters/${visit}/findings`);
    const row = res.body.items.find((f: { fieldName: string }) => f.fieldName === "ANTERIOR_CHAMBER");

    // Not the raw key. A reader of an old note should see words.
    expect(row).toBeTruthy();
    expect(row.label).toBe("Anterior chamber");
  });
});
