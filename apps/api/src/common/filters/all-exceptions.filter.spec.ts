import { ArgumentsHost, BadRequestException, Logger } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { AllExceptionsFilter, ErrorResponse } from './all-exceptions.filter.js';

function run(exception: unknown) {
  const reply = vi.fn();
  const adapterHost = { httpAdapter: { reply, getRequestUrl: () => '/x' } } as unknown as HttpAdapterHost;
  const host = {
    switchToHttp: () => ({ getRequest: () => ({}), getResponse: () => ({}) }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter(adapterHost).catch(exception, host);
  const [, body, status] = reply.mock.calls[0] as [unknown, ErrorResponse, number];
  return { body, status };
}

describe('AllExceptionsFilter', () => {
  it('keeps HttpException status and validation messages', () => {
    const { body, status } = run(new BadRequestException(['name must be a string']));
    expect(status).toBe(400);
    expect(body.message).toEqual(['name must be a string']);
    expect(body.path).toBe('/x');
  });

  it('hides unknown error details behind a 500', () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { body, status } = run(new Error('db password leaked'));
    expect(status).toBe(500);
    expect(body.message).toBe('Internal server error');
  });
});
