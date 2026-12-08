import moment from "moment";
import { isValidObjectId, Types } from "mongoose";
import GroundPatientCall from "src/models/clicknic/GroundPatientCall";
import Patient from "src/models/clicknic/Patient";
import Volunteer from "src/models/clicknic/Volunteer";

/**
 * Sevak (ground team) report for a date range: patients each sevak registered
 * through the sevak form, and the calls they made to those patients.
 * Dates are YYYY-MM-DD and include the whole day; no dates means all time.
 */

/** Aggregations do not cast strings, so scope ids must be ObjectIds there. */
const toObjectId = (value: any) =>
	typeof value === "string" && isValidObjectId(value)
		? new Types.ObjectId(value)
		: value;

export const buildDateRange = (from?: string, to?: string) => {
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

const repeatsOf = { $max: [0, { $subtract: ["$attempts", 1] }] };

export async function buildGroundReport(
	rawScope: { tenant: any; clinic: any },
	query: { from?: string; to?: string; volunteer?: string },
) {
	const scope = {
		tenant: toObjectId(rawScope.tenant),
		clinic: toObjectId(rawScope.clinic),
	};
	const createdAt = buildDateRange(query.from, query.to);
	const volunteerId =
		query.volunteer && isValidObjectId(query.volunteer)
			? new Types.ObjectId(query.volunteer)
			: undefined;

	const patientMatch: Record<string, any> = {
		...scope,
		deleted: { $ne: true },
		volunteer: volunteerId ?? { $exists: true, $ne: null },
		...(createdAt && { createdAt }),
	};
	const callMatch: Record<string, any> = {
		...scope,
		...(volunteerId && { volunteer: volunteerId }),
		...(createdAt && { createdAt }),
	};

	const [registered, callFacets, sevaks] = await Promise.all([
		Patient.aggregate([
			{ $match: patientMatch },
			{ $group: { _id: "$volunteer", count: { $sum: 1 } } },
		]),
		GroundPatientCall.aggregate([
			{ $match: callMatch },
			{
				$facet: {
					bySevak: [
						{
							$group: {
								_id: { volunteer: "$volunteer", patient: "$patient" },
								attempts: { $sum: 1 },
							},
						},
						{
							$group: {
								_id: "$_id.volunteer",
								total_calls: { $sum: "$attempts" },
								unique_patients_called: { $sum: 1 },
								repeated_calls: { $sum: repeatsOf },
							},
						},
					],
					overall: [
						{ $group: { _id: "$patient", attempts: { $sum: 1 } } },
						{
							$group: {
								_id: null,
								total_calls: { $sum: "$attempts" },
								unique_patients_called: { $sum: 1 },
								repeated_calls: { $sum: repeatsOf },
								repeated_patients: {
									$sum: { $cond: [{ $gt: ["$attempts", 1] }, 1, 0] },
								},
							},
						},
					],
				},
			},
		]),
		Volunteer.find({ ...scope, ...(volunteerId && { _id: volunteerId }) })
			.select("_id name phone deleted last_active_at")
			.lean(),
	]);

	const registeredBySevak = new Map<string, number>(
		registered.map((r: any) => [String(r._id), r.count]),
	);
	const facet = callFacets[0] ?? { bySevak: [], overall: [] };
	const callsBySevak = new Map<string, any>(
		facet.bySevak.map((c: any) => [String(c._id), c]),
	);
	const overall = facet.overall[0] ?? {
		total_calls: 0,
		unique_patients_called: 0,
		repeated_calls: 0,
		repeated_patients: 0,
	};

	const by_sevak = sevaks
		.map((s: any) => {
			const id = String(s._id);
			const calls = callsBySevak.get(id);
			return {
				volunteer_id: id,
				name: s.name ?? "",
				phone: s.phone ?? "",
				registered_patients: registeredBySevak.get(id) ?? 0,
				total_calls: calls?.total_calls ?? 0,
				unique_patients_called: calls?.unique_patients_called ?? 0,
				repeated_calls: calls?.repeated_calls ?? 0,
				last_active_at: s.last_active_at
					? new Date(s.last_active_at).toISOString()
					: null,
				deleted: !!s.deleted,
			};
		})
		// A removed sevak is listed only if they did work in this range.
		.filter((s) => !s.deleted || s.registered_patients || s.total_calls)
		.map(({ deleted, ...rest }) => rest)
		.sort(
			(a, b) =>
				b.registered_patients - a.registered_patients ||
				b.total_calls - a.total_calls ||
				a.name.localeCompare(b.name),
		);

	return {
		summary: {
			// Summed from the per-sevak counts, so both always agree.
			registered_patients: [...registeredBySevak.values()].reduce(
				(sum, n) => sum + n,
				0,
			),
			total_calls: overall.total_calls,
			unique_patients_called: overall.unique_patients_called,
			repeated_calls: overall.repeated_calls,
			repeated_patients: overall.repeated_patients,
			active_sevaks: by_sevak.filter(
				(s) => s.registered_patients > 0 || s.total_calls > 0,
			).length,
		},
		by_sevak,
	};
}
