declare global {
  namespace Express {
    interface Request {
      /** Correlates logs, jobs and error responses for one request. */
      requestId: string;
    }
  }
}

export {};
