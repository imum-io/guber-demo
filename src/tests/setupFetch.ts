// Polyfill global fetch for Jest
import fetch, { Request, Response, Headers } from 'node-fetch';

(global as any).fetch   = fetch as any;
(global as any).Request = Request;
(global as any).Response = Response;
(global as any).Headers  = Headers;
