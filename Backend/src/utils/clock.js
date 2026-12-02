// All business deadlines use this clock so the panel can move time in development.
export function now() {
  if (process.env.NODE_ENV === "development" && process.env.TEST_CLOCK_ISO) {
    const simulated = new Date(process.env.TEST_CLOCK_ISO);
    if (!Number.isNaN(simulated.getTime())) return simulated;
  }
  return new Date();
}
