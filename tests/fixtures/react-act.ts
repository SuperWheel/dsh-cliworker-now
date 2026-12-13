// React 19 concurrent test renderers require an explicit act environment.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
