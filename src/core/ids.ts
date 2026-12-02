/** 可复现的 id。同一 seed 得到同一串 id，方便测试和本地规则模式。 */
export function createIdFactory(seed = 1) {
  let state = seed >>> 0;
  return (prefix: string) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return `${prefix}_${state.toString(36)}`;
  };
}

export type IdFactory = ReturnType<typeof createIdFactory>;
