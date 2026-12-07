import moment from "moment";
import { isValidObjectId, Types } from "mongoose";
import { Summary } from "src/config/modules";
import { isAdminAuthenticated } from "src/guard/auth.guard";
import GroundPatientCall from "src/models/clicknic/GroundPatientCall";
import Patient from "src/models/clicknic/Patient";
import Volunteer from "src/models/clicknic/Volunteer";
import { normalizeQuery } from "src/utils/access-grants";
import { createElysia } from "src/utils/createElysia";
import { R } from "src/utils/response-helpers";
import schema from "./ground-call.schema";

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const scopeFilter = (user: any) => {
	const { doctor, ...scope } = normalizeQuery({}, user) as any;
	return scope as { tenant: any; clinic: any };
};

const patientPopulate = {
	path: "patient",
	select: "_id id name phone age gender village",
	populate: {
		path: "village",
		select: "_id id name",
	},
};

const volunteerPopulate = {
	path: "volunteer",
	select: "_id name phone",
};

const buildDateRange = (from?: string, to?: string) => {
	if (!from && !to) return undefined;
	const range: Record<string, Date> = {};
	if (from) {
		const d = moment(from, "YYYY-MM-DD", true);
		if (d.isValid()) range.$gte = d.startOf("day").toDate();
	}
	if (to) {
		const d = moment(to, "YYYY-MM-DD", true);
		if (d.isValid()) range.$lte = d.endOf("day").toDate();
	}
	return Object.keys(range).length ? range : undefined;
};

const buildCallFilter = async (
	query: {
		search?: string;
		outcome?: string;
		repeatedOnly?: string;
		volunteer?: string;
		from?: string;
		to?: string;
	},
	scope: { tenant: any; clinic: any },
): Promise<{ filter: Record<string, any>; empty: boolean }> => {
	const baseScope: Record<string, any> = { ...scope };

	if (query.volunteer) {
		if (!isValidObjectId(query.volunteer)) return { filter: {}, empty: true };
		baseScope.volunteer = new Types.ObjectId(query.volunteer);
	}

	const createdAt = buildDateRange(query.from, query.to);
	if (createdAt) baseScope.createdAt = createdAt;

	const search = query.search?.trim();
	if (search) {
		const regex = new RegExp(
			search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
			"i",
		);
		const [patients, volunteers] = await Promise.all([
			Patient.find(
				{ ...scope, $or: [{ name: regex }, { phone: regex }] },
				{ _id: 1 },
			).lean(),
			Volunteer.find(
				{ ...scope, $or: [{ name: regex }, { phone: regex }] },
				{ _id: 1 },
			).lean(),
		]);
		const orConditions: Record<string, any>[] = [];
		if (patients.length) {
			orConditions.push({ patient: { $in: patients.map((p) => p._id) } });
		}
		if (volunteers.length) {
			orConditions.push({ volunteer: { $in: volunteers.map((v) => v._id) } });
		}
		if (!orConditions.length) return { filter: {}, empty: true };
		baseScope.$or = orConditions;
	}

	if (query.repeatedOnly === "true") {
		const repeated = await GroundPatientCall.aggregate([
			{ $match: baseScope },
			{ $group: { _id: "$patient", attempts: { $sum: 1 } } },
			{ $match: { attempts: { $gt: 1 } } },
			{ $project: { _id: 1 } },
		]);
		if (!repeated.length) return { filter: {}, empty: true };
		baseScope.patient = { $in: repeated.map((r) => r._id) };
	}

	if (query.outcome) baseScope.outcome = query.outcome;

	return { filter: baseScope, empty: false };
};

const getAttemptCounts = async (
	scope: { tenant: any; clinic: any },
	patientIds: any[],
) => {
	if (!patientIds.length) return new Map<string, number>();
	const counts = await GroundPatientCall.aggregate([
		{
			$match: {
				...scope,
				patient: { $in: patientIds },
			},
		},
		{ $group: { _id: "$patient", attempts: { $sum: 1 } } },
	]);
	return new Map<string, number>(
		counts.map((c: any) => [String(c._id), c.attempts]),
	);
};

const enrichCalls = (
	calls: any[],
	attemptCountByPatient: Map<string, number>,
) =>
	calls.map((call) => {
		const patientId = call.patient?._id ? String(call.patient._id) : "";
		const attemptCount = patientId
			? (attemptCountByPatient.get(patientId) ?? 1)
			: 1;
		return {
			...call,
			attemptCount,
			repeatCount: Math.max(0, attemptCount - 1),
			repeated: attemptCount > 1,
		};
	});

const buildSummaryRows = (enrichedCalls: any[]) => {
	const grouped = new Map<
		string,
		{
			patient_id: string;
			patient_code?: number;
			patient_name: string;
			patient_phone: string;
			village: string;
			total_calls: number;
			repeat_count: number;
			repeated: boolean;
			first_called_at: string;
			last_called_at: string;
			last_outcome: string;
			volunteerNames: Set<string>;
		}
	>();

	for (const call of enrichedCalls) {
		const patient = call.patient;
		const key = patient?._id ? String(patient._id) : String(call._id);
		const villageName =
			patient?.village && typeof patient.village === "object"
				? patient.village.name
				: "";
		const volLabel = call.volunteer?.name
			? `${call.volunteer.name}${call.volunteer.phone ? ` (${call.volunteer.phone})` : ""}`
			: "";
		const existing = grouped.get(key);
		if (!existing) {
			grouped.set(key, {
				patient_id: key,
				...(patient?.id !== undefined && { patient_code: patient.id }),
				patient_name: patient?.name || "Unknown",
				patient_phone: patient?.phone || "",
				village: villageName || "",
				total_calls: call.attemptCount,
				repeat_count: call.repeatCount,
				repeated: call.repeated,
				first_called_at: call.createdAt,
				last_called_at: call.createdAt,
				last_outcome: call.outcome,
				volunteerNames: new Set(volLabel ? [volLabel] : []),
			});
		} else {
			if (new Date(call.createdAt) < new Date(existing.first_called_at)) {
				existing.first_called_at = call.createdAt;
			}
			if (new Date(call.createdAt) > new Date(existing.last_called_at)) {
				existing.last_called_at = call.createdAt;
				existing.last_outcome = call.outcome;
			}
			if (volLabel) existing.volunteerNames.add(volLabel);
		}
	}

	return [...grouped.values()]
		.map(({ volunteerNames, ...rest }) => ({
			...rest,
			volunteers: [...volunteerNames].join(", "),
		}))
		.sort(
			(a, b) =>
				b.total_calls - a.total_calls ||
				new Date(b.last_called_at).getTime() -
					new Date(a.last_called_at).getTime(),
		);
};

export default createElysia({ prefix: schema.meta.name }).guard(
	{
		detail: {
			tags: [schema.meta.name],
			summary: Summary([schema.meta.module]),
		},
		beforeHandle: isAdminAuthenticated,
	},
	(app) =>
		app
			.get(
				"/",
				async ({ query, user }) => {
					const page = Math.max(0, Number.parseInt(query.page, 10) || 0);
					const size = Math.max(
						1,
						Math.min(100, Number.parseInt(query.size, 10) || 10),
					);
					const scope = scopeFilter(user);
					const { filter, empty } = await buildCallFilter(query, scope);

					if (empty) {
						return R(`${schema.meta.name} list data`, [], true, {
							pages: 0,
							total: 0,
							page,
							size,
						});
					}

					const [calls, total] = await Promise.all([
						GroundPatientCall.find(filter)
							.populate(patientPopulate)
							.populate(volunteerPopulate)
							.skip(page * size)
							.limit(size)
							.sort({ createdAt: -1 })
							.lean(),
						GroundPatientCall.countDocuments(filter),
					]);

					const patientIds = [
						...new Set(
							calls
								.map((c: any) => c.patient?._id)
								.filter(Boolean)
								.map((id) => new Types.ObjectId(id)),
						),
					];
					const attemptCounts = await getAttemptCounts(scope, patientIds);
					const list = plain(enrichCalls(calls, attemptCounts));

					return R(`${schema.meta.name} list data`, list, true, {
						pages: Math.ceil(total / size),
						total,
						page,
						size,
					});
				},
				schema.list,
			)
			.get(
				"/insight",
				async ({ user }) => {
					const scope = scopeFilter(user);
					const startOfDay = moment().startOf("day").toDate();

					const [grouped, todayCalls] = await Promise.all([
						GroundPatientCall.aggregate([
							{ $match: scope },
							{ $group: { _id: "$patient", attempts: { $sum: 1 } } },
							{
								$group: {
									_id: null,
									total_calls: { $sum: "$attempts" },
									unique_patients: { $sum: 1 },
									repeated_calls: {
										$sum: { $max: [0, { $subtract: ["$attempts", 1] }] },
									},
									repeated_patients: {
										$sum: { $cond: [{ $gt: ["$attempts", 1] }, 1, 0] },
									},
								},
							},
						]),
						GroundPatientCall.countDocuments({
							...scope,
							createdAt: { $gte: startOfDay },
						}),
					]);

					const summary = grouped[0] ?? {
						total_calls: 0,
						unique_patients: 0,
						repeated_calls: 0,
						repeated_patients: 0,
					};

					return R(`${schema.meta.name} insight`, {
						total_calls: summary.total_calls,
						unique_patients: summary.unique_patients,
						repeated_calls: summary.repeated_calls,
						repeated_patients: summary.repeated_patients,
						today_calls: todayCalls,
					});
				},
				schema.insight,
			)
			.get(
				"/volunteers",
				async ({ user }) => {
					const scope = scopeFilter(user);
					const list = await Volunteer.find({ ...scope, deleted: false })
						.select("_id name phone")
						.sort({ name: 1 })
						.lean();
					return R(`${schema.meta.name} volunteers`, plain(list));
				},
				schema.volunteers,
			)
			.get(
				"/export",
				async ({ query, user }) => {
					const scope = scopeFilter(user);
					const { filter, empty } = await buildCallFilter(query, scope);

					if (empty) {
						return R(`${schema.meta.name} export`, { calls: [], summary: [] });
					}

					const calls = await GroundPatientCall.find(filter)
						.populate(patientPopulate)
						.populate(volunteerPopulate)
						.sort({ createdAt: -1 })
						.lean();

					const patientIds = [
						...new Set(
							calls
								.map((c: any) => c.patient?._id)
								.filter(Boolean)
								.map((id) => new Types.ObjectId(id)),
						),
					];
					const attemptCounts = await getAttemptCounts(scope, patientIds);
					const enriched = plain(enrichCalls(calls, attemptCounts));
					const summary = buildSummaryRows(enriched);

					return R(`${schema.meta.name} export`, {
						calls: enriched,
						summary,
					});
				},
				schema.exportCalls,
			),
);
