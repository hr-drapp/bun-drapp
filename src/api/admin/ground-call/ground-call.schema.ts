import { t } from "elysia";
import { ModuleId } from "src/config/modules";
import { GROUND_CALL_OUTCOMES } from "src/models/clicknic/GroundPatientCall";
import { MetaPaginationSchema } from "src/utils/common";

const name = "ground-call";

const outcomeUnion = t.Union(
	GROUND_CALL_OUTCOMES.map((outcome) => t.Literal(outcome)),
);

const detailSchema = t.Object({
	_id: t.String(),
	patient: t.Optional(
		t.Union([
			t.Object({
				_id: t.String(),
				id: t.Optional(t.Number()),
				name: t.String(),
				phone: t.String(),
				age: t.Optional(t.Number()),
				gender: t.Optional(t.Number()),
				village: t.Optional(
					t.Union([
						t.String(),
						t.Object({
							_id: t.String(),
							id: t.Optional(t.Number()),
							name: t.String(),
						}),
						t.Null(),
					]),
				),
			}),
			t.Null(),
		]),
	),
	volunteer: t.Optional(
		t.Union([
			t.Object({
				_id: t.String(),
				name: t.String(),
				phone: t.String(),
			}),
			t.Null(),
		]),
	),
	outcome: outcomeUnion,
	durationSeconds: t.Optional(t.Number()),
	note: t.Optional(t.String()),
	attemptCount: t.Number(),
	repeatCount: t.Number(),
	repeated: t.Boolean(),
	createdAt: t.String(),
	updatedAt: t.String(),
});

const insightSchema = t.Object({
	total_calls: t.Number(),
	unique_patients: t.Number(),
	repeated_calls: t.Number(),
	repeated_patients: t.Number(),
	today_calls: t.Number(),
});

const reportSummarySchema = t.Object({
	registered_patients: t.Number(),
	total_calls: t.Number(),
	unique_patients_called: t.Number(),
	repeated_calls: t.Number(),
	repeated_patients: t.Number(),
	active_sevaks: t.Number(),
});

const reportSevakSchema = t.Object({
	volunteer_id: t.String(),
	name: t.String(),
	phone: t.String(),
	registered_patients: t.Number(),
	total_calls: t.Number(),
	unique_patients_called: t.Number(),
	repeated_calls: t.Number(),
	last_active_at: t.Optional(t.Union([t.String(), t.Null()])),
});

const volunteerOptionSchema = t.Object({
	_id: t.String(),
	name: t.String(),
	phone: t.String(),
});

const exportSummarySchema = t.Object({
	patient_id: t.String(),
	patient_code: t.Optional(t.Number()),
	patient_name: t.String(),
	patient_phone: t.String(),
	village: t.String(),
	total_calls: t.Number(),
	repeat_count: t.Number(),
	repeated: t.Boolean(),
	first_called_at: t.String(),
	last_called_at: t.String(),
	last_outcome: t.String(),
	volunteers: t.String(),
});

const filterQuerySchema = {
	search: t.Optional(t.String()),
	outcome: t.Optional(outcomeUnion),
	repeatedOnly: t.Optional(t.String()),
	volunteer: t.Optional(t.String()),
	from: t.Optional(t.String()),
	to: t.Optional(t.String()),
};

export default {
	meta: {
		name,
		detail: detailSchema,
		module: ModuleId.GROUND_CALLS,
	},
	list: {
		query: t.Object({
			page: t.String(),
			size: t.String(),
			...filterQuerySchema,
		}),
		response: {
			200: t.Object(
				{
					status: t.Boolean(),
					message: t.String(),
					data: t.Array(detailSchema),
					meta: MetaPaginationSchema,
				},
				{ description: `${name} list response` },
			),
		},
		detail: { operationId: "list" },
	},
	insight: {
		response: {
			200: t.Object(
				{ status: t.Boolean(), message: t.String(), data: insightSchema },
				{ description: `${name} insight response` },
			),
		},
		detail: { operationId: "insight" },
	},
	report: {
		query: t.Object({
			from: t.Optional(t.String()),
			to: t.Optional(t.String()),
			volunteer: t.Optional(t.String()),
		}),
		response: {
			200: t.Object(
				{
					status: t.Boolean(),
					message: t.String(),
					data: t.Object({
						summary: reportSummarySchema,
						by_sevak: t.Array(reportSevakSchema),
					}),
				},
				{ description: `${name} report response` },
			),
		},
		detail: { operationId: "report" },
	},
	volunteers: {
		response: {
			200: t.Object(
				{
					status: t.Boolean(),
					message: t.String(),
					data: t.Array(volunteerOptionSchema),
				},
				{ description: `${name} volunteers response` },
			),
		},
		detail: { operationId: "volunteers" },
	},
	exportCalls: {
		query: t.Object(filterQuerySchema),
		response: {
			200: t.Object(
				{
					status: t.Boolean(),
					message: t.String(),
					data: t.Object({
						calls: t.Array(detailSchema),
						summary: t.Array(exportSummarySchema),
					}),
				},
				{ description: `${name} export response` },
			),
		},
		detail: { operationId: "exportCalls" },
	},
};
