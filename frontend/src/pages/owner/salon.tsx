import { OwnerClinicPage } from './clinic';

/** The salon dashboard reuses the clinic booking tools with salon labels. */
export function OwnerSalonPage() {
  return <OwnerClinicPage kind="SALON" />;
}
