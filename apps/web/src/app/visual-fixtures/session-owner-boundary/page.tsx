import { notFound } from "next/navigation";
import { isLocalVisualParityFixtureMode } from "@/lib/visualParity/fixtureMode";
import SessionOwnerBoundaryFixture from "./SessionOwnerBoundaryFixture";

export default function SessionOwnerBoundaryFixturePage() {
  if (!isLocalVisualParityFixtureMode()) notFound();
  return <SessionOwnerBoundaryFixture />;
}
