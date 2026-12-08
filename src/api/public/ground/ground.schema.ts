import { t } from "elysia";
import { GROUND_CALL_OUTCOMES } from "src/models/clicknic/GroundPatientCall";
import { MetaPaginationSchema } from "src/utils/common";

const name = "ground";

const clinicSchema = t.Object({
	_id: t.String(),
	id: t.Optional(t.Number()),
	name: t.Optional(t.String()),
	logo: t.Optional(t.String()),
});

const volunteerSchema = t.Object({
	_id: t.String(),
	name: t.String(),
	phone: t.String(),
	token: t.Optional(t.String()),
	clinic: t.Optional(clinicSchema),
});

const villageSchema = t.Object({
	_id: t.String(),
	id: t.Optional(t.Number()),
	name: t.String(),
});

const patientSchema = t.Object({
	_id: t.String(),
	id: t.Optional(t.Number()),
	name: t.String(),
	phone: t.String(),
	age: t.Optional(t.Number()),
	gender: t.Optional(t.Number()),
	village: t.Optional(t.Union([villageSchema, t.String(), t.Null()])),
	createdAt: t.String(),
});

const callSchema = t.Object({
	_id: t.String(),
	patient: t.Object({
		_id: t.String(),
		id: t.Optional(t.Number()),
		name: t.String(),
		phone: t.String(),
	}),
	outcome: t.Union(GROUND_CALL_OUTCOMES.map((outcome) => t.Literal(outcome))),
	durationSeconds: t.Optional(t.Number()),
	note: t.Optional(t.String()),
	createdAt: t.String(),
	attemptCount: t.Number(),
	repeated: t.Boolean(),
});

const ok = (data: any, description: string) => ({
	200: t.Object(
		{ status: t.Boolean(), message: t.String(), data },
		{ description },
	),
});

export default {
	meta: { name },
	clinic: {
		query: t.Object({ c: t.Optional(t.String()) }),
		response: ok(clinicSchema, `${name} clinic response`),
		detail: { operationId: "clinic" },
	},
	register: {
		body: t.Object({
			name: t.String({ minLength: 2, maxLength: 60 }),
			phone: t.String({ minLength: 10, maxLength: 15 }),
			c: t.Optional(t.String()),
		}),
		response: ok(volunteerSchema, `${name} register response`),
		detail: { operationId: "register" },
	},
	me: {
		response: ok(volunteerSchema, `${name} me response`),
		detail: { operationId: "me" },
	},
	villages: {
		response: ok(t.Array(villageSchema), `${name} villages response`),
		detail: { operationId: "villages" },
	},
	createVillage: {
		body: t.Object({ name: t.String({ minLength: 2, maxLength: 60 }) }),
		response: ok(villageSchema, `${name} create village response`),
		detail: { operationId: "createVillage" },
	},
	createPatient: {
		body: t.Object({
			name: t.String({ minLength: 2, maxLength: 80 }),
			phone: t.String({ minLength: 10, maxLength: 15 }),
			age: t.Number({ minimum: 0, maximum: 120 }),
			gender: t.Number({ minimum: 1, maximum: 3 }),
			village: t.Optional(t.String()),
		}),
		response: ok(
			t.Object({ patient: patientSchema, duplicate: t.Boolean() }),
			`${name} create patient response`,
		),
		detail: { operationId: "createPatient" },
	},
	myPatients: {
		response: ok(
			t.Object({
				today: t.Number(),
				total: t.Number(),
				recent: t.Array(patientSchema),
			}),
			`${name} my patients response`,
		),
		detail: { operationId: "myPatients" },
	},
	recordCall: {
		body: t.Object({
			patientId: t.String(),
			outcome: t.Union(
				GROUND_CALL_OUTCOMES.map((outcome) => t.Literal(outcome)),
			),
			durationSeconds: t.Optional(t.Integer({ minimum: 0, maximum: 86400 })),
			note: t.Optional(t.String({ maxLength: 500 })),
			/** Device-made id; a repeat upload with the same id is not saved twice. */
			clientId: t.Optional(t.String({ maxLength: 64 })),
			/** When the sevak tapped call (ISO). Lets calls made offline keep their time. */
			calledAt: t.Optional(t.String()),
		}),
		response: ok(callSchema, `${name} record call response`),
		detail: { operationId: "recordPatientCall" },
	},
	listCalls: {
		query: t.Object({
			page: t.Optional(t.String()),
			size: t.Optional(t.String()),
			patientId: t.Optional(t.String()),
			outcome: t.Optional(
				t.Union(GROUND_CALL_OUTCOMES.map((outcome) => t.Literal(outcome))),
			),
			repeatedOnly: t.Optional(t.String()),
		}),
		response: {
			200: t.Object(
				{
					status: t.Boolean(),
					message: t.String(),
					data: t.Array(callSchema),
					meta: MetaPaginationSchema,
				},
				{ description: `${name} call history response` },
			),
		},
		detail: { operationId: "listPatientCalls" },
	},
};
