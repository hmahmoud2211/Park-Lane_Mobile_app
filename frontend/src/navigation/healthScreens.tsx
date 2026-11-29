import { HealthNotifier } from '../features/health/components/HealthNotifier';
import { ClinicAppointmentScreen } from '../screens/ClinicAppointmentScreen';
import { ClinicBookingScreen } from '../screens/ClinicBookingScreen';
import { ClinicDoctorScreen } from '../screens/ClinicDoctorScreen';
import { ClinicScreen } from '../screens/ClinicScreen';
import { HealthConsultationScreen } from '../screens/HealthConsultationScreen';
import { HealthDocumentScreen } from '../screens/HealthDocumentScreen';
import { HealthItemFormScreen } from '../screens/HealthItemFormScreen';
import { HealthOnboardingScreen } from '../screens/HealthOnboardingScreen';
import { HealthPassportScreen } from '../screens/HealthPassportScreen';
import { HealthProfileScreen } from '../screens/HealthProfileScreen';
import { HealthRecordsScreen } from '../screens/HealthRecordsScreen';
import { HealthReviewScreen } from '../screens/HealthReviewScreen';
import { HealthSettingsScreen } from '../screens/HealthSettingsScreen';
import { HealthShareScreen } from '../screens/HealthShareScreen';
import { HealthSummaryScreen } from '../screens/HealthSummaryScreen';
import { HealthUploadScreen } from '../screens/HealthUploadScreen';

/**
 * Health Passport's and the clinic's screens, and the notifier that opens them. AppNavigator `require`s this module
 * behind a build-time check, so the store build leaves them out altogether while Google Play's organization account
 * is pending (flags.health).
 */
export const healthScreens = {
  HealthPassport: HealthPassportScreen,
  HealthOnboarding: HealthOnboardingScreen,
  HealthProfile: HealthProfileScreen,
  HealthRecords: HealthRecordsScreen,
  HealthDocument: HealthDocumentScreen,
  HealthUpload: HealthUploadScreen,
  HealthReview: HealthReviewScreen,
  HealthItemForm: HealthItemFormScreen,
  HealthSummary: HealthSummaryScreen,
  HealthSettings: HealthSettingsScreen,
  HealthShare: HealthShareScreen,
  HealthConsultation: HealthConsultationScreen,
  Clinic: ClinicScreen,
  ClinicDoctor: ClinicDoctorScreen,
  ClinicBooking: ClinicBookingScreen,
  ClinicAppointment: ClinicAppointmentScreen,
} as const;

export { HealthNotifier };
