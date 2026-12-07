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
}

export default getModelForClass(GroundPatientCallClass);
