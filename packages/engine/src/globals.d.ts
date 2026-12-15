/**
 * Runtime-agnostic globals the engine may use. Available in every target runtime (Node ≥17,
 * modern browsers, Electron), but declared here so the engine doesn't pull in DOM or Node types.
 */
declare function structuredClone<T>(value: T): T;
