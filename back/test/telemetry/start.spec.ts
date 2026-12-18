import { startTelemetry } from 'src/telemetry/tracing';

jest.mock('src/telemetry/tracing', () => ({
  startTelemetry: jest.fn(),
}));

describe('telemetry start', () => {
  it('should start the telemetry when main.ts imports it', () => {
    jest.isolateModules(() => {
      require('src/telemetry/start');
    });

    expect(startTelemetry).toHaveBeenCalledTimes(1);
  });
});
