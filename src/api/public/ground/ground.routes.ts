import { randomUUID } from "crypto";
import { isValidObjectId, Types } from "mongoose";
import { R } from "src/utils/response-helpers";
import { createElysia } from "src/utils/createElysia";
import { customError } from "src/utils/AppErr";
import schema from "./ground.schema";
import Clinic from "src/models/clicknic/Clinic";
import Volunteer from "src/models/clicknic/Volunteer";
import Village from "src/models/clicknic/Village";
import Patient from "src/models/clicknic/Patient";
import GroundPatientCall from "src/models/clicknic/GroundPatientCall";
import Wati from "src/utils/Wati";

/**
 * Public "ground team" form API. No admin login: a volunteer registers once
 * with name + phone and gets a device token (kept in localStorage) that must
 * be sent as `x-volunteer-token` on every other call. All writes are scoped to
 * the volunteer's clinic/tenant.
 */

const TOKEN_HEADER = "x-volunteer-token";
/** WATI template (no variables) sent to each new beneficiary. */
const WELCOME_TEMPLATE = "matrushakti_v2";
const wati = new Wati();

/** Keep the last 10 digits; Indian mobiles start with 6-9. */
const normalizePhone = (raw: string) => {
	const digits = `${raw ?? ""}`.replace(/\D/g, "").slice(-10);
	return /^[6-9]\d{9}$/.test(digits) ? digits : null;
};

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toJSON = <T>(doc: T): any => JSON.parse(JSON.stringify(doc));

/** Device call time, accepted only if it is within the last 60 days and not in the future. */
const parseCalledAt = (raw?: string) => {
	if (!raw) return undefined;
	const at = new Date(raw);
	const now = Date.now();
	if (Number.isNaN(at.getTime())) return undefined;
	if (at.getTime() > now + 5 * 60_000) return undefined;
	if (at.getTime() < now - 60 * 24 * 60 * 60_000) return undefined;
	return at;
};

/** `c` may be the clinic's numeric id or its _id; falls back to the default clinic. */
const resolveClinic = async (c?: string) => {
	if (c) {
		const byKey = isValidObjectId(c)
			? await Clinic.findById(c).lean()
			: /^\d+$/.test(c)
				? await Clinic.findOne({ id: Number(c) }).lean()
				: null;
		if (byKey) return byKey;
	}
	return (
		(await Clinic.findOne({ default: true }).lean()) ??
		(await Clinic.findOne().sort({ createdAt: 1 }).lean())
	);
};

const clinicView = (clinic: any) => ({
	_id: String(clinic._id),
	id: clinic.id,
	name: clinic.name,
	logo: clinic.logo,
});

const patientView = (p: any) => ({
	_id: String(p._id),
	id: p.id,
	name: p.name,
	phone: p.phone,
	age: p.age,
	gender: p.gender,
	village:
		p.village && typeof p.village === "object"
			? { _id: String(p.village._id), id: p.village.id, name: p.village.name }
			: (p.village ?? null),
	createdAt: new Date(p.createdAt).toISOString(),
});

const startOfToday = () => {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	return d;
};

const patientCallView = (
	call: any,
	patient: any,
	attemptCount: number,
) => ({
	_id: String(call._id),
	patient: {
		_id: String(patient._id),
		...(patient.id !== undefined && { id: patient.id }),
		name: patient.name,
		phone: patient.phone,
	},
	outcome: call.outcome,
	...(call.durationSeconds !== undefined && {
		durationSeconds: call.durationSeconds,
	}),
	...(call.note && { note: call.note }),
	createdAt: new Date(call.createdAt).toISOString(),
	attemptCount,
	repeated: attemptCount > 1,
});

export default createElysia({ prefix: schema.meta.name }).guard(
	{ detail: { tags: ["public-ground"] } },
	(app) =>
		app
			.get(
				"/clinic",
				async ({ query }) => {
					const clinic = await resolveClinic(query.c);
					if (!clinic) return customError("क्लिनिक नहीं मिला");
					return R("clinic", clinicView(clinic));
				},
				schema.clinic,
			)
			.post(
				"/volunteer",
				async ({ body }) => {
					const phone = normalizePhone(body.phone);
					if (!phone) return customError("सही 10 अंकों का मोबाइल नंबर डालें");

					const clinic = await resolveClinic(body.c);
					if (!clinic) return customError("क्लिनिक नहीं मिला");

					// Same phone again (new phone / cleared browser) → same volunteer, same token.
					let volunteer = await Volunteer.findOne({
						clinic: clinic._id,
						phone,
					}).select("+token");

					if (volunteer?.deleted) {
						return customError("आपका खाता बंद है, क्लिनिक से संपर्क करें");
					}

					if (volunteer) {
						volunteer.name = body.name.trim();
						volunteer.last_active_at = new Date();
						await volunteer.save();
					} else {
						volunteer = await Volunteer.create({
							clinic: clinic._id,
							tenant: clinic.tenant,
							name: body.name.trim(),
							phone,
							token: randomUUID(),
							last_active_at: new Date(),
						});
					}

					return R("स्वागत है", {
						_id: String(volunteer._id),
						name: volunteer.name,
						phone: volunteer.phone,
						token: volunteer.token,
						clinic: clinicView(clinic),
					});
				},
				schema.register,
			)
			// Everything below needs the volunteer's device token.
			.derive(async ({ headers }) => {
				const token = (headers as Record<string, string | undefined>)[TOKEN_HEADER];
				const volunteer = token
					? await Volunteer.findOne({ token, deleted: false }).lean()
					: null;
				return { volunteer };
			})
			.onBeforeHandle(({ volunteer }) => {
				if (!volunteer) return R("दोबारा नाम और नंबर डालें", null, false);
			})
			.get(
				"/me",
				async ({ volunteer }) => {
					const v = volunteer!;
					const clinic = await Clinic.findById(v.clinic).lean();
					return R("me", {
						_id: String(v._id),
						name: v.name,
						phone: v.phone,
						...(clinic && { clinic: clinicView(clinic) }),
					});
				},
				schema.me,
			)
			.get(
				"/villages",
				async ({ volunteer }) => {
					const v = volunteer!;
					const list = await Village.find({
						clinic: v.clinic,
						deleted: false,
					})
						.sort({ name: 1 })
						.lean();
					return R(
						"villages",
						list.map((x) => ({ _id: String(x._id), id: x.id, name: x.name })),
					);
				},
				schema.villages,
			)
			.post(
				"/village",
				async ({ body, volunteer }) => {
					const v = volunteer!;
					const name = body.name.trim().replace(/\s+/g, " ");
					// Reuse an existing village with the same name instead of duplicating it.
					const existing = await Village.findOne({
						clinic: v.clinic,
						deleted: false,
						name: { $regex: new RegExp(`^${escapeRegex(name)}$`, "i") },
					}).lean();
					const village =
						existing ??
						toJSON(
							await Village.create({ name, clinic: v.clinic, tenant: v.tenant }),
						);
					return R("गाँव जुड़ गया", {
						_id: String(village._id),
						id: village.id,
						name: village.name,
					});
				},
				schema.createVillage,
			)
			.post(
				"/patient",
				async ({ body, volunteer }) => {
					const v = volunteer!;
					const phone = normalizePhone(body.phone);
					if (!phone) return customError("सही 10 अंकों का मोबाइल नंबर डालें");

					const name = body.name.trim().replace(/\s+/g, " ");

					let village: string | undefined;
					if (body.village) {
						if (!isValidObjectId(body.village)) return customError("गाँव सही नहीं है");
						const found = await Village.exists({
							_id: body.village,
							clinic: v.clinic,
						});
						if (!found) return customError("गाँव सही नहीं है");
						village = body.village;
					}

					// Double-tap / re-entry guard: same name + phone already in this clinic.
					const duplicate = await Patient.findOne({
						clinic: v.clinic,
						phone,
						deleted: false,
						name: { $regex: new RegExp(`^${escapeRegex(name)}$`, "i") },
					})
						.populate("village")
						.lean();

					if (duplicate) {
						return R("यह मरीज़ पहले से जुड़ा है", {
							patient: patientView(duplicate),
							duplicate: true,
						});
					}

					const created = await Patient.create({
						name,
						phone,
						age: body.age,
						gender: body.gender,
						...(village && { village }),
						clinic: v.clinic,
						tenant: v.tenant,
						volunteer: v._id,
					});

					await Volunteer.updateOne(
						{ _id: v._id },
						{ last_active_at: new Date() },
					);

					// WhatsApp greeting to the new beneficiary; never blocks the save.
					void wati
						.sendTemplateMessage({
							phone,
							templateName: WELCOME_TEMPLATE,
						})
						.catch((err) => {
							console.error("Failed to send WATI welcome to beneficiary:", err);
						});

					const entry = await Patient.findById(created._id)
						.populate("village")
						.lean();

					return R("मरीज़ जुड़ गया", {
						patient: patientView(entry),
						duplicate: false,
					});
				},
				schema.createPatient,
			)
			.get(
				"/my-patients",
				async ({ volunteer }) => {
					const v = volunteer!;
					const base = { volunteer: v._id, deleted: false };
					const [today, total, recent] = await Promise.all([
						Patient.countDocuments({
							...base,
							createdAt: { $gte: startOfToday() },
						}),
						Patient.countDocuments(base),
						Patient.find(base)
							.populate("village")
							.sort({ createdAt: -1 })
							.limit(10)
							.lean(),
					]);
					return R("my patients", {
						today,
						total,
						recent: recent.map(patientView),
					});
				},
				schema.myPatients,
			)
			.post(
				"/calls",
				async ({ body, volunteer }) => {
					const v = volunteer!;
					if (!isValidObjectId(body.patientId)) {
						return customError("Invalid patient");
					}

					const patient = await Patient.findOne({
						_id: body.patientId,
						clinic: v.clinic,
						volunteer: v._id,
						deleted: false,
					})
						.select("_id id name phone")
						.lean();
					if (!patient) return customError("Invalid patient");

					const clientId = body.clientId?.trim() || undefined;
					const existing = clientId
						? await GroundPatientCall.findOne({
								volunteer: v._id,
								clientId,
							}).lean()
						: null;

					const call =
						existing ??
						(await GroundPatientCall.create({
							clinic: v.clinic,
							tenant: v.tenant,
							patient: patient._id,
							volunteer: v._id,
							outcome: body.outcome,
							...(body.durationSeconds !== undefined && {
								durationSeconds: body.durationSeconds,
							}),
							...(body.note?.trim() && { note: body.note.trim() }),
							...(clientId && { clientId }),
							...(parseCalledAt(body.calledAt) && {
								createdAt: parseCalledAt(body.calledAt),
							}),
						}));
					const attemptCount = await GroundPatientCall.countDocuments({
						clinic: v.clinic,
						volunteer: v._id,
						patient: patient._id,
					});

					await Volunteer.updateOne(
						{ _id: v._id },
						{ last_active_at: new Date() },
					);

					return R(
						"call recorded",
						patientCallView(call, patient, attemptCount),
					);
				},
				schema.recordCall,
			)
			.get(
				"/calls",
				async ({ query, volunteer }) => {
					const v = volunteer!;
					const page = Math.max(
						0,
						Number.parseInt(query.page || "0", 10) || 0,
					);
					const size = Math.max(
						1,
						Math.min(100, Number.parseInt(query.size || "10", 10) || 10),
					);
					const filter: Record<string, any> = {
						clinic: v.clinic,
						tenant: v.tenant,
						volunteer: v._id,
					};
					if (query.patientId) {
						if (!isValidObjectId(query.patientId)) {
							return customError("Invalid patient");
						}
						filter.patient = new Types.ObjectId(query.patientId);
					}

					let repeatedPatientIds: any[] | undefined;
					if (query.repeatedOnly === "true") {
						const repeated = await GroundPatientCall.aggregate([
							{ $match: filter },
							{ $group: { _id: "$patient", attempts: { $sum: 1 } } },
							{ $match: { attempts: { $gt: 1 } } },
							{ $project: { _id: 1 } },
						]);
						repeatedPatientIds = repeated.map((entry) => entry._id);
					}

					const callFilter: Record<string, any> = { ...filter };
					if (query.outcome) callFilter.outcome = query.outcome;
					if (repeatedPatientIds) {
						callFilter.patient = { $in: repeatedPatientIds };
					}

					const [calls, total] =
						repeatedPatientIds?.length === 0
							? [[], 0]
							: await Promise.all([
									GroundPatientCall.find(callFilter)
										.populate("patient", "id name phone")
										.sort({ createdAt: -1 })
										.skip(page * size)
										.limit(size)
										.lean(),
									GroundPatientCall.countDocuments(callFilter),
								]);

					const patientIds = [
						...new Set(calls.map((call: any) => String(call.patient._id))),
					];
					const attemptCounts = await GroundPatientCall.aggregate([
						{
							$match: {
								clinic: v.clinic,
								volunteer: v._id,
								patient: {
									$in: patientIds.map((id) => new Types.ObjectId(id)),
								},
							},
						},
						{ $group: { _id: "$patient", attempts: { $sum: 1 } } },
					]);
					const attemptCountByPatient = new Map(
						attemptCounts.map((entry: any) => [
							String(entry._id),
							entry.attempts,
						]),
					);

					return R(
						"call history",
						calls.map((call: any) =>
							patientCallView(
								call,
								call.patient,
								attemptCountByPatient.get(String(call.patient._id)) ?? 0,
							),
						),
						true,
						{
							pages: Math.ceil(total / size),
							total,
							page,
							size,
						},
					);
				},
				schema.listCalls,
			),
);
