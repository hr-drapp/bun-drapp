import { createElysia } from "src/utils/createElysia";

/** Admin Routes */
import authRoutes from "./auth/auth.routes";
import rolesRoutes from "./roles/roles.routes";
import moduleRoutes from "./modules/module.routes";
import adminsRoutes from "./admins/admins.routes";
import doctorRoutes from "./doctor/doctor.routes";
import doctorTimeSlotRoutes from "./doctor-time-slot/doctor-time-slot.routes";
import patientRoutes from "./patient/patient.routes";
import villageRoutes from "./village/village.routes";
import appointmentRoutes from "./appointment/appointment.routes";
import prescriptionRoutes from "./prescription/prescription.routes";
import patientHealthRecordRoutes from "./patient-health-record/patient-health-record.routes";
import mediaRoutes from "./media/media.routes";
import schemaVisualizerRoutes from "./schema-visualizer/schema-visualizer.routes";
import dashboardRoutes from "./dashboard/dashboard.routes";
import ivrCallRequestRoutes from "./ivr-call-request/ivr-call-request.routes";
import ivrBreakRoutes from "./ivr-break/ivr-break.routes";
import webhookLogRoutes from "./webhook-log/webhook-log.routes";
import callRoutes from "./call/call.routes";
import groundCallRoutes from "./ground-call/ground-call.routes";
/** Admin Routes */
export const adminRoutes = createElysia({ prefix: "/admin" });
adminRoutes.use(authRoutes);
adminRoutes.use(rolesRoutes);
adminRoutes.use(moduleRoutes);
adminRoutes.use(adminsRoutes);

// Doctor Route
adminRoutes.use(doctorRoutes);
adminRoutes.use(doctorTimeSlotRoutes);

// Patient Route
adminRoutes.use(patientRoutes);

// Village Route
adminRoutes.use(villageRoutes);

// Appointment Route
adminRoutes.use(appointmentRoutes);
adminRoutes.use(prescriptionRoutes);

// Patient Health Record Route
adminRoutes.use(patientHealthRecordRoutes);

// Media Route
adminRoutes.use(mediaRoutes);

// Dashboard Route
adminRoutes.use(dashboardRoutes);

// IVR Call Request Route
adminRoutes.use(ivrCallRequestRoutes);
adminRoutes.use(ivrBreakRoutes);

// Webhook Log Route
adminRoutes.use(webhookLogRoutes);

// Click-to-call (Knowlarity)
adminRoutes.use(callRoutes);

// Ground Call Logs
adminRoutes.use(groundCallRoutes);

/** Schema Visualizer */
adminRoutes.use(schemaVisualizerRoutes);
