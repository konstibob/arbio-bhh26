/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as healthCheck from "../healthCheck.js";
import type * as http from "../http.js";
import type * as lib_demoMeasurements from "../lib/demoMeasurements.js";
import type * as lib_gemini from "../lib/gemini.js";
import type * as lib_providerStatusHelpers from "../lib/providerStatusHelpers.js";
import type * as lib_seedRetry from "../lib/seedRetry.js";
import type * as lib_sensorPayload from "../lib/sensorPayload.js";
import type * as lib_speechHelpers from "../lib/speechHelpers.js";
import type * as lib_temperature from "../lib/temperature.js";
import type * as lib_time from "../lib/time.js";
import type * as providerStatus from "../providerStatus.js";
import type * as seed from "../seed.js";
import type * as sensors from "../sensors.js";
import type * as speech from "../speech.js";
import type * as units from "../units.js";
import type * as workflows from "../workflows.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  healthCheck: typeof healthCheck;
  http: typeof http;
  "lib/demoMeasurements": typeof lib_demoMeasurements;
  "lib/gemini": typeof lib_gemini;
  "lib/providerStatusHelpers": typeof lib_providerStatusHelpers;
  "lib/seedRetry": typeof lib_seedRetry;
  "lib/sensorPayload": typeof lib_sensorPayload;
  "lib/speechHelpers": typeof lib_speechHelpers;
  "lib/temperature": typeof lib_temperature;
  "lib/time": typeof lib_time;
  providerStatus: typeof providerStatus;
  seed: typeof seed;
  sensors: typeof sensors;
  speech: typeof speech;
  units: typeof units;
  workflows: typeof workflows;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
