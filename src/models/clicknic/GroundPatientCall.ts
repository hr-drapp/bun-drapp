import {
	getModelForClass,
	index,
	modelOptions,
	prop,
} from "@typegoose/typegoose";
import type { Ref } from "@typegoose/typegoose";
import { ClinicClass } from "./Clinic";
import { PatientClass } from "./Patient";
import { TenantClass } from "./Tenant";
import { VolunteerClass } from "./Volunteer";

export const GROUND_CALL_OUTCOMES = [
	/** Sevak tapped "call" in the app; the result was not recorded. */
	"dialed",
	"answered",
	"no_answer",
	"busy",
	"callback_requested",
	"wrong_number",
	"other",
] as const;

export type GroundCallOutcome = (typeof GROUND_CALL_OUTCOMES)[number];

@index({ clinic: 1, volunteer: 1, createdAt: -1 })
@index({ clinic: 1, volunteer: 1, patient: 1, createdAt: -1 })
@index({ volunteer: 1, clientId: 1 }, { sparse: true })
@modelOptions({
	schemaOptions: { collection: "ground_patient_call", timestamps: true },
})
export class GroundPatientCallClass {
	@prop({ ref: () => ClinicClass, required: true })
	public clinic!: Ref<ClinicClass>;

	@prop({ ref: () => TenantClass, required: true })
	public tenant!: Ref<TenantClass>;

	@prop({ ref: () => PatientClass, required: true })
	public patient!: Ref<PatientClass>;

	@prop({ ref: () => VolunteerClass, required: true })
	public volunteer!: Ref<VolunteerClass>;

	@prop({ required: true, enum: [...GROUND_CALL_OUTCOMES] })
	public outcome!: GroundCallOutcome;

	@prop({ min: 0 })
	public durationSeconds?: number;

	@prop({ trim: true, maxlength: 500 })
	public note?: string;

	/** Id made on the sevak's device, so a retried upload is not saved twice. */
	@prop({ trim: true, maxlength: 64 })
	public clientId?: string;
}

export default getModelForClass(GroundPatientCallClass);
