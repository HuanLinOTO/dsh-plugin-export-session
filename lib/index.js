import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

//#region node_modules/.pnpm/@deepseek-ai+cosmokit@1.10.0-alpha.2/node_modules/@deepseek-ai/cosmokit/lib/index.js
/** Return true when a value is `null` or `undefined`. */
function isNullable(value) {
	return value === null || value === void 0;
}
/** Return true for non-array object values. */
function isPlainObject(data) {
	return data && typeof data === "object" && !Array.isArray(data);
}
/** Filter object entries and return a new object. */
function filterKeys(object, filter) {
	return Object.fromEntries(Object.entries(object).filter(([key, value]) => filter(key, value)));
}
/** Map object values while preserving the original key set. */
function mapValues(object, transform) {
	return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, transform(value, key)]));
}
/** Pick selected keys from an object, optionally including `undefined` values. */
function pick(source, keys, forced) {
	if (!keys) return { ...source };
	const result = {};
	for (const key of keys) if (forced || source[key] !== void 0) result[key] = source[key];
	return result;
}
/** Shared config references used by schema validators and plugin runtimes. */
const write = Symbol.for("cosmokit.volatile.write");
function snapshot(value, ancestors = /* @__PURE__ */ new Set()) {
	if (typeof value === "function") throw new TypeError("volatile config cannot contain functions");
	if (value === null || typeof value !== "object") return value;
	if (ancestors.has(value)) throw new TypeError("volatile config cannot contain cycles");
	ancestors.add(value);
	try {
		if (Array.isArray(value)) return Object.freeze(value.map((item) => snapshot(item, ancestors)));
		if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new TypeError("volatile config objects must be plain objects or arrays");
		return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, snapshot(item, ancestors)])));
	} finally {
		ancestors.delete(value);
	}
}
/**
* Create a detached reference containing an immutable copy of the supplied data.
* @param value - validated config data; class instances and functions are unsupported.
* @returns a reference whose value is updated only by its owning runtime.
*/
function createVolatile(value) {
	let current = snapshot(value);
	return Object.freeze({
		get: () => current,
		[write]: (value$1) => {
			current = value$1;
		}
	});
}
/**
* Identify references across ESM/CJS copies of the shared library.
* @param value - a parsed config value.
* @returns whether the value implements the shared reference protocol.
*/
function isVolatile(value) {
	return typeof value === "object" && value !== null && write in value;
}
/** Test values using `instanceof` with a `toStringTag` fallback. */
function is(type, value) {
	if (arguments.length === 1) return (value$1) => is(type, value$1);
	return type in globalThis && value instanceof globalThis[type] || Object.prototype.toString.call(value).slice(8, -1) === type;
}
function isArrayBufferLike(value) {
	return is("ArrayBuffer", value) || is("SharedArrayBuffer", value);
}
function isArrayBufferSource(value) {
	return isArrayBufferLike(value) || ArrayBuffer.isView(value);
}
/** Binary source detection and base64/hex conversion helpers. */
var Binary;
(function(Binary$1) {
	Binary$1.is = isArrayBufferLike;
	Binary$1.isSource = isArrayBufferSource;
	function fromSource(source) {
		if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
		else return source;
	}
	Binary$1.fromSource = fromSource;
	function toBase64(source) {
		source = fromSource(source);
		if (typeof Buffer !== "undefined") return Buffer.from(source).toString("base64");
		let binary = "";
		const bytes = new Uint8Array(source);
		for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
		return btoa(binary);
	}
	Binary$1.toBase64 = toBase64;
	function fromBase64(source) {
		if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "base64"));
		return Uint8Array.from(atob(source), (c) => c.charCodeAt(0));
	}
	Binary$1.fromBase64 = fromBase64;
	function toHex(source) {
		source = fromSource(source);
		if (typeof Buffer !== "undefined") return Buffer.from(source).toString("hex");
		return Array.from(new Uint8Array(source), (byte) => byte.toString(16).padStart(2, "0")).join("");
	}
	Binary$1.toHex = toHex;
	function fromHex(source) {
		if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "hex"));
		const hex = source.length % 2 === 0 ? source : source.slice(0, source.length - 1);
		const buffer = [];
		for (let i = 0; i < hex.length; i += 2) buffer.push(parseInt(`${hex[i]}${hex[i + 1]}`, 16));
		return Uint8Array.from(buffer).buffer;
	}
	Binary$1.fromHex = fromHex;
})(Binary || (Binary = {}));
/** Decode a base64 string into binary data. */
const base64ToArrayBuffer = Binary.fromBase64;
/** Encode binary data as base64. */
const arrayBufferToBase64 = Binary.toBase64;
/** Decode a hex string into binary data. */
const hexToArrayBuffer = Binary.fromHex;
/** Encode binary data as hex. */
const arrayBufferToHex = Binary.toHex;
/** Deep-clone common JavaScript values while preserving prototypes and cycles. */
function clone(source, refs = /* @__PURE__ */ new Map()) {
	if (!source || typeof source !== "object") return source;
	if (is("Date", source)) return new Date(source.valueOf());
	if (is("RegExp", source)) return new RegExp(source.source, source.flags);
	if (isArrayBufferLike(source)) return source.slice(0);
	if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
	const cached = refs.get(source);
	if (cached) return cached;
	if (Array.isArray(source)) {
		const result$1 = [];
		refs.set(source, result$1);
		source.forEach((value, index) => {
			result$1[index] = Reflect.apply(clone, null, [value, refs]);
		});
		return result$1;
	}
	const result = Object.create(Object.getPrototypeOf(source));
	refs.set(source, result);
	for (const key of Reflect.ownKeys(source)) {
		const descriptor = { ...Reflect.getOwnPropertyDescriptor(source, key) };
		if ("value" in descriptor) descriptor.value = Reflect.apply(clone, null, [descriptor.value, refs]);
		Reflect.defineProperty(result, key, descriptor);
	}
	return result;
}
/**
* Compare values recursively, treating two volatile references as equal regardless of value.
* Strict comparison distinguishes null/undefined, treats opaque objects by identity,
* compares URLs by normalized href, treats array holes as undefined, and considers distinct cyclic structures unequal.
* @param a - first value.
* @param b - second value.
* @param strict - whether to require strict data equality outside volatile references.
* @returns whether the values compare equal.
*/
function deepEqual(a, b, strict) {
	const ancestors = /* @__PURE__ */ new Set();
	function compare(a$1, b$1) {
		if (a$1 === b$1) return true;
		if (isVolatile(a$1) || isVolatile(b$1)) return isVolatile(a$1) && isVolatile(b$1);
		if (!strict && isNullable(a$1) && isNullable(b$1)) return true;
		if (typeof a$1 !== typeof b$1 || typeof a$1 !== "object" || !a$1 || !b$1) return false;
		if (ancestors.has(a$1)) return false;
		function check(test, then) {
			return test(a$1) ? test(b$1) ? then(a$1, b$1) : false : test(b$1) ? false : void 0;
		}
		ancestors.add(a$1);
		try {
			return check(Array.isArray, (a$2, b$2) => {
				if (a$2.length !== b$2.length) return false;
				for (let index = 0; index < a$2.length; index++) if (!compare(a$2[index], b$2[index])) return false;
				return true;
			}) ?? check(is("Date"), (a$2, b$2) => a$2.valueOf() === b$2.valueOf()) ?? check(is("URL"), (a$2, b$2) => a$2.href === b$2.href) ?? check(is("RegExp"), (a$2, b$2) => a$2.source === b$2.source && a$2.flags === b$2.flags) ?? check(isArrayBufferLike, (a$2, b$2) => {
				if (a$2.byteLength !== b$2.byteLength) return false;
				const viewA = new Uint8Array(a$2);
				const viewB = new Uint8Array(b$2);
				for (let i = 0; i < viewA.length; i++) if (viewA[i] !== viewB[i]) return false;
				return true;
			}) ?? ((!strict || [a$1, b$1].every((value) => Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) && Object.keys({
				...a$1,
				...b$1
			}).every((key) => compare(a$1[key], b$1[key])));
		} finally {
			ancestors.delete(a$1);
		}
	}
	return compare(a, b);
}
/** Time constants plus parsing and formatting helpers. */
var Time;
(function(Time$1) {
	Time$1.millisecond = 1;
	Time$1.second = 1e3;
	Time$1.minute = Time$1.second * 60;
	Time$1.hour = Time$1.minute * 60;
	Time$1.day = Time$1.hour * 24;
	Time$1.week = Time$1.day * 7;
	let timezoneOffset = (/* @__PURE__ */ new Date()).getTimezoneOffset();
	function setTimezoneOffset(offset) {
		timezoneOffset = offset;
	}
	Time$1.setTimezoneOffset = setTimezoneOffset;
	function getTimezoneOffset() {
		return timezoneOffset;
	}
	Time$1.getTimezoneOffset = getTimezoneOffset;
	function getDateNumber(date = /* @__PURE__ */ new Date(), offset) {
		if (typeof date === "number") date = new Date(date);
		if (offset === void 0) offset = timezoneOffset;
		return Math.floor((date.valueOf() / Time$1.minute - offset) / 1440);
	}
	Time$1.getDateNumber = getDateNumber;
	function fromDateNumber(value, offset) {
		const date = new Date(value * Time$1.day);
		if (offset === void 0) offset = timezoneOffset;
		return new Date(+date + offset * Time$1.minute);
	}
	Time$1.fromDateNumber = fromDateNumber;
	const numeric = /\d+(?:\.\d+)?/.source;
	const timeRegExp = /* @__PURE__ */ new RegExp(`^${[
		"w(?:eek(?:s)?)?",
		"d(?:ay(?:s)?)?",
		"h(?:our(?:s)?)?",
		"m(?:in(?:ute)?(?:s)?)?",
		"s(?:ec(?:ond)?(?:s)?)?"
	].map((unit) => `(${numeric}${unit})?`).join("")}$`);
	function parseTime(source) {
		const capture = timeRegExp.exec(source);
		if (!capture) return 0;
		return (parseFloat(capture[1]) * Time$1.week || 0) + (parseFloat(capture[2]) * Time$1.day || 0) + (parseFloat(capture[3]) * Time$1.hour || 0) + (parseFloat(capture[4]) * Time$1.minute || 0) + (parseFloat(capture[5]) * Time$1.second || 0);
	}
	Time$1.parseTime = parseTime;
	function parseDate(date) {
		const parsed = parseTime(date);
		if (parsed) date = Date.now() + parsed;
		else if (/^\d{1,2}(:\d{1,2}){1,2}$/.test(date)) date = `${(/* @__PURE__ */ new Date()).toLocaleDateString()}-${date}`;
		else if (/^\d{1,2}-\d{1,2}-\d{1,2}(:\d{1,2}){1,2}$/.test(date)) date = `${(/* @__PURE__ */ new Date()).getFullYear()}-${date}`;
		return date ? new Date(date) : /* @__PURE__ */ new Date();
	}
	Time$1.parseDate = parseDate;
	function format(ms) {
		const abs = Math.abs(ms);
		if (abs >= Time$1.day - Time$1.hour / 2) return Math.round(ms / Time$1.day) + "d";
		else if (abs >= Time$1.hour - Time$1.minute / 2) return Math.round(ms / Time$1.hour) + "h";
		else if (abs >= Time$1.minute - Time$1.second / 2) return Math.round(ms / Time$1.minute) + "m";
		else if (abs >= Time$1.second) return Math.round(ms / Time$1.second) + "s";
		return ms + "ms";
	}
	Time$1.format = format;
	function toDigits(source, length = 2) {
		return source.toString().padStart(length, "0");
	}
	Time$1.toDigits = toDigits;
	function template(template$1, time = /* @__PURE__ */ new Date()) {
		return template$1.replace("yyyy", time.getFullYear().toString()).replace("yy", time.getFullYear().toString().slice(2)).replace("MM", toDigits(time.getMonth() + 1)).replace("dd", toDigits(time.getDate())).replace("hh", toDigits(time.getHours())).replace("mm", toDigits(time.getMinutes())).replace("ss", toDigits(time.getSeconds())).replace("SSS", toDigits(time.getMilliseconds(), 3));
	}
	Time$1.template = template;
})(Time || (Time = {}));

//#endregion
//#region node_modules/.pnpm/@deepseek-ai+schemastery@3.20.0-alpha.2/node_modules/@deepseek-ai/schemastery/lib/index.mjs
const kSchema = Symbol.for("schemastery");
const kValidationError = Symbol.for("ValidationError");
globalThis.__schemastery_index__ ??= 0;
globalThis.__schemastery_refs__ = void 0;
var ValidationError = class extends TypeError {
	options;
	name = "ValidationError";
	constructor(message, options) {
		let prefix = "$";
		for (const segment of options.path || []) if (typeof segment === "string") prefix += "." + segment;
		else if (typeof segment === "number") prefix += "[" + segment + "]";
		else if (typeof segment === "symbol") prefix += `[Symbol(${segment.toString()})]`;
		if (prefix.startsWith(".")) prefix = prefix.slice(1);
		super((prefix === "$" ? "" : `${prefix} `) + message);
		this.options = options;
	}
	static is(error) {
		return !!error?.[kValidationError];
	}
};
Object.defineProperty(ValidationError.prototype, kValidationError, { value: true });
const Schema = function(options) {
	const schema = function(data, options$1 = {}) {
		return Schema.resolve(data, schema, options$1)[0];
	};
	if (options.refs) {
		const refs = mapValues(options.refs, (options$1) => new Schema(options$1));
		const getRef = (uid) => refs[uid];
		for (const key in refs) {
			const options$1 = refs[key];
			options$1.sKey = getRef(options$1.sKey);
			options$1.inner = getRef(options$1.inner);
			options$1.list = options$1.list && options$1.list.map(getRef);
			options$1.dict = options$1.dict && mapValues(options$1.dict, getRef);
		}
		return refs[options.uid];
	}
	Object.assign(schema, options);
	if (typeof schema.callback === "string") try {
		schema.callback = new Function("return " + schema.callback)();
	} catch {}
	Object.defineProperty(schema, "uid", { value: globalThis.__schemastery_index__++ });
	Object.setPrototypeOf(schema, Schema.prototype);
	schema.meta ||= {};
	schema.toString = schema.toString.bind(schema);
	return schema;
};
Schema.prototype = Object.create(Function.prototype);
Schema.prototype[kSchema] = true;
Object.defineProperty(Schema.prototype, "~standard", { get() {
	return {
		version: 1,
		vendor: "schemastery",
		validate: (value) => {
			try {
				return { value: Schema.resolve(value, this, {})[0] };
			} catch (error) {
				if (ValidationError.is(error)) return { issues: [{
					message: error.message,
					path: error.options.path
				}] };
				throw error;
			}
		}
	};
} });
Schema.ValidationError = ValidationError;
Schema.prototype.toJSON = function toJSON() {
	if (globalThis.__schemastery_refs__) {
		globalThis.__schemastery_refs__[this.uid] ??= JSON.parse(JSON.stringify({ ...this }));
		return this.uid;
	}
	globalThis.__schemastery_refs__ = { [this.uid]: { ...this } };
	globalThis.__schemastery_refs__[this.uid] = JSON.parse(JSON.stringify({ ...this }));
	const result = {
		uid: this.uid,
		refs: globalThis.__schemastery_refs__
	};
	globalThis.__schemastery_refs__ = void 0;
	return result;
};
Schema.prototype.set = function set(key, value) {
	this.dict[key] = value;
	return this;
};
Schema.prototype.push = function push(value) {
	this.list.push(value);
	return this;
};
function mergeDesc(original, messages) {
	const result = typeof original === "string" ? { "": original } : { ...original };
	for (const locale in messages) {
		const value = messages[locale];
		if (value?.$description || value?.$desc) result[locale] = value.$description || value.$desc;
		else if (typeof value === "string") result[locale] = value;
	}
	return result;
}
function getInner(value) {
	return value?.$value ?? value?.$inner;
}
function extractKeys(data) {
	return filterKeys(data ?? {}, (key) => !key.startsWith("$"));
}
Schema.prototype.i18n = function i18n(messages) {
	const schema = Schema(this);
	const desc = mergeDesc(schema.meta.description, messages);
	if (Object.keys(desc).length) schema.meta.description = desc;
	if (schema.dict) schema.dict = mapValues(schema.dict, (inner, key) => {
		return inner.i18n(mapValues(messages, (data) => getInner(data)?.[key] ?? data?.[key]));
	});
	if (schema.list) schema.list = schema.list.map((inner, index) => {
		return inner.i18n(mapValues(messages, (data = {}) => {
			if (Array.isArray(getInner(data))) return getInner(data)[index];
			if (Array.isArray(data)) return data[index];
			return extractKeys(data);
		}));
	});
	if (schema.inner) schema.inner = schema.inner.i18n(mapValues(messages, (data) => {
		if (getInner(data)) return getInner(data);
		return extractKeys(data);
	}));
	if (schema.sKey) schema.sKey = schema.sKey.i18n(mapValues(messages, (data) => data?.$key));
	return schema;
};
Schema.prototype.extra = function extra(key, value) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
};
for (const key of [
	"required",
	"disabled",
	"collapse",
	"hidden",
	"loose"
]) Object.assign(Schema.prototype, { [key](value = true) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
} });
Schema.prototype.deprecated = function deprecated() {
	const schema = Schema(this);
	schema.meta.badges ||= [];
	schema.meta.badges.push({
		text: "deprecated",
		type: "danger"
	});
	return schema;
};
Schema.prototype.experimental = function experimental() {
	const schema = Schema(this);
	schema.meta.badges ||= [];
	schema.meta.badges.push({
		text: "experimental",
		type: "warning"
	});
	return schema;
};
Schema.prototype.pattern = function pattern(regexp) {
	const schema = Schema(this);
	const pattern$1 = pick(regexp, ["source", "flags"]);
	schema.meta = {
		...schema.meta,
		pattern: pattern$1
	};
	return schema;
};
Schema.prototype.simplify = function simplify(value) {
	if (isVolatile(value)) value = value.get();
	if (deepEqual(value, this.meta.default, this.type === "dict")) return null;
	if (isNullable(value)) return value;
	if (this.type === "object" || this.type === "dict") {
		const result = {};
		for (const key in value) {
			const item = (this.type === "object" ? this.dict[key] : this.inner)?.simplify(value[key]);
			if (this.type === "dict" || !isNullable(item)) result[key] = item;
		}
		if (deepEqual(result, this.meta.default, this.type === "dict")) return null;
		return result;
	} else if (this.type === "array" || this.type === "tuple") {
		const result = [];
		value.forEach((value$1, index) => {
			const schema = this.type === "array" ? this.inner : this.list[index];
			const item = schema ? schema.simplify(value$1) : value$1;
			result.push(item);
		});
		return result;
	} else if (this.type === "intersect") {
		const result = {};
		for (const item of this.list) Object.assign(result, item.simplify(value));
		return result;
	} else if (this.type === "union") for (const schema of this.list) try {
		Schema.resolve(value, schema, {});
		return schema.simplify(value);
	} catch {}
	return value;
};
Schema.prototype.toString = function toString(inline) {
	return formatters[this.type]?.(this, inline) ?? `Schema<${this.type}>`;
};
Schema.prototype.role = function role(role$1, extra) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		role: role$1,
		extra
	};
	return schema;
};
for (const key of [
	"default",
	"link",
	"comment",
	"description",
	"max",
	"min",
	"step"
]) Object.assign(Schema.prototype, { [key](value) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
} });
Schema.prototype.volatile = function volatile() {
	if (this.meta.volatile) throw new TypeError("volatile schema is already wrapped");
	return this.extra("volatile", true);
};
const resolvers = {};
const checkedVolatile = Symbol("checked-volatile-schema");
function validateVolatileSchema(schema, path = [], blocked = false, seen = /* @__PURE__ */ new Map()) {
	const states = seen.get(schema) ?? /* @__PURE__ */ new Set();
	if (states.has(blocked)) return;
	states.add(blocked);
	seen.set(schema, states);
	if (schema.meta?.volatile && blocked) throw new ValidationError("volatile fields require a fixed object path without an enclosing volatile field", { path });
	const nested = blocked || !!schema.meta?.volatile;
	if (schema.dict) for (const [key, child] of Object.entries(schema.dict)) validateVolatileSchema(child, [...path, key], nested, seen);
	if (schema.sKey) validateVolatileSchema(schema.sKey, [...path, "<key>"], true, seen);
	if (schema.inner && (schema.type !== "lazy" || schema.inner[kSchema])) validateVolatileSchema(schema.inner, [...path, "*"], true, seen);
	if (schema.list) for (let index = 0; index < schema.list.length; index++) validateVolatileSchema(schema.list[index], [...path, String(index)], true, seen);
}
Schema.extend = function extend(type, resolve$1) {
	resolvers[type] = resolve$1;
};
Schema.resolve = function resolve$1(data, schema, options = {}, strict = false) {
	if (!schema) return [data];
	if (!options[checkedVolatile]) {
		validateVolatileSchema(schema, options.path);
		options = {
			...options,
			[checkedVolatile]: true
		};
	}
	if (schema.meta?.volatile) {
		const inner = Schema(schema);
		inner.meta = {
			...schema.meta,
			volatile: false
		};
		const [value, adapted] = Schema.resolve(data, inner, options, strict);
		try {
			return [createVolatile(value), adapted];
		} catch (error) {
			throw new ValidationError(error instanceof Error ? error.message : String(error), options);
		}
	}
	if (options.ignore?.(data, schema)) return [data];
	if (isNullable(data) && schema.type !== "lazy") {
		if (schema.meta.required) throw new ValidationError(`missing required value`, options);
		let current = schema;
		let fallback = schema.meta.default;
		while (current?.type === "intersect" && isNullable(fallback)) {
			current = current.list[0];
			fallback = current?.meta.default;
		}
		if (isNullable(fallback)) return [data];
		data = clone(fallback);
	}
	const callback = resolvers[schema.type];
	if (!callback) throw new ValidationError(`unsupported type "${schema.type}"`, options);
	try {
		return callback(data, schema, options, strict);
	} catch (error) {
		if (!schema.meta.loose) throw error;
		return [schema.meta.default];
	}
};
Schema.from = function from(source) {
	if (isNullable(source)) return Schema.any();
	else if ([
		"string",
		"number",
		"boolean"
	].includes(typeof source)) return Schema.const(source).required();
	else if (source[kSchema]) return source;
	else if (typeof source === "function") switch (source) {
		case String: return Schema.string().required();
		case Number: return Schema.number().required();
		case Boolean: return Schema.boolean().required();
		case Function: return Schema.function().required();
		default: return Schema.is(source).required();
	}
	else throw new TypeError(`cannot infer schema from ${source}`);
};
Schema.lazy = function lazy(builder) {
	const toJSON = () => {
		if (!schema.inner[kSchema]) {
			schema.inner = schema.builder();
			schema.inner.meta = {
				...schema.meta,
				...schema.inner.meta
			};
		}
		return schema.inner.toJSON();
	};
	const schema = new Schema({
		type: "lazy",
		builder,
		inner: { toJSON }
	});
	return schema;
};
Schema.natural = function natural() {
	return Schema.number().step(1).min(0);
};
Schema.percent = function percent() {
	return Schema.number().step(.01).min(0).max(1).role("slider");
};
Schema.date = function date() {
	return Schema.union([Schema.is(Date), Schema.transform(Schema.string().role("datetime"), (value, options) => {
		const date$1 = new Date(value);
		if (isNaN(+date$1)) throw new ValidationError(`invalid date "${value}"`, options);
		return date$1;
	}, true)]);
};
Schema.regExp = function regExp(flag = "") {
	return Schema.union([Schema.is(RegExp), Schema.transform(Schema.string().role("regexp", { flag }), (value, options) => {
		try {
			return new RegExp(value, flag);
		} catch (e) {
			throw new ValidationError(e.message, options);
		}
	}, true)]);
};
Schema.arrayBuffer = function arrayBuffer(encoding) {
	return Schema.union([
		Schema.is(ArrayBuffer),
		Schema.is(SharedArrayBuffer),
		Schema.transform(Schema.any(), (value, options) => {
			if (Binary.isSource(value)) return Binary.fromSource(value);
			throw new ValidationError(`expected ArrayBufferSource but got ${value}`, options);
		}, true),
		...encoding ? [Schema.transform(Schema.string(), (value, options) => {
			try {
				return encoding === "base64" ? Binary.fromBase64(value) : Binary.fromHex(value);
			} catch (e) {
				throw new ValidationError(e.message, options);
			}
		}, true)] : []
	]);
};
Schema.extend("lazy", (data, schema, options, strict) => {
	if (!schema.inner[kSchema]) {
		schema.inner = schema.builder();
		schema.inner.meta = {
			...schema.meta,
			...schema.inner.meta
		};
		validateVolatileSchema(schema.inner, options.path, true);
	}
	return Schema.resolve(data, schema.inner, options, strict);
});
Schema.extend("any", (data) => {
	return [data];
});
Schema.extend("never", (data, _, options) => {
	throw new ValidationError(`expected nullable but got ${data}`, options);
});
Schema.extend("const", (data, { value }, options) => {
	if (deepEqual(data, value)) return [value];
	throw new ValidationError(`expected ${value} but got ${data}`, options);
});
function checkWithinRange(data, meta, description, options, skipMin = false) {
	const { max = Infinity, min = -Infinity } = meta;
	if (data > max) throw new ValidationError(`expected ${description} <= ${max} but got ${data}`, options);
	if (data < min && !skipMin) throw new ValidationError(`expected ${description} >= ${min} but got ${data}`, options);
}
Schema.extend("string", (data, { meta }, options) => {
	if (typeof data !== "string") throw new ValidationError(`expected string but got ${data}`, options);
	if (meta.pattern) {
		const regexp = new RegExp(meta.pattern.source, meta.pattern.flags);
		if (!regexp.test(data)) throw new ValidationError(`expect string to match regexp ${regexp}`, options);
	}
	checkWithinRange(data.length, meta, "string length", options);
	return [data];
});
function decimalShift(data, digits) {
	const str = data.toString();
	if (str.includes("e")) return data * Math.pow(10, digits);
	const index = str.indexOf(".");
	if (index === -1) return data * Math.pow(10, digits);
	const frac = str.slice(index + 1);
	const integer = str.slice(0, index);
	if (frac.length <= digits) return +(integer + frac.padEnd(digits, "0"));
	return +(integer + frac.slice(0, digits) + "." + frac.slice(digits));
}
function isMultipleOf(data, min, step) {
	step = Math.abs(step);
	if (!/^\d+\.\d+$/.test(step.toString())) return (data - min) % step === 0;
	const index = step.toString().indexOf(".");
	const digits = step.toString().slice(index + 1).length;
	return Math.abs(decimalShift(data, digits) - decimalShift(min, digits)) % decimalShift(step, digits) === 0;
}
Schema.extend("number", (data, { meta }, options) => {
	if (typeof data !== "number") throw new ValidationError(`expected number but got ${data}`, options);
	checkWithinRange(data, meta, "number", options);
	const { step } = meta;
	if (step && !isMultipleOf(data, meta.min ?? 0, step)) throw new ValidationError(`expected number multiple of ${step} but got ${data}`, options);
	return [data];
});
Schema.extend("boolean", (data, _, options) => {
	if (typeof data === "boolean") return [data];
	throw new ValidationError(`expected boolean but got ${data}`, options);
});
Schema.extend("bitset", (data, { bits, meta }, options) => {
	let value = 0, keys = [];
	if (typeof data === "number") {
		value = data;
		for (const key in bits) if (data & bits[key]) keys.push(key);
	} else if (Array.isArray(data)) {
		keys = data;
		for (const key of keys) {
			if (typeof key !== "string") throw new ValidationError(`expected string but got ${key}`, options);
			if (key in bits) value |= bits[key];
		}
	} else throw new ValidationError(`expected number or array but got ${data}`, options);
	if (value === meta.default) return [value];
	return [value, keys];
});
Schema.extend("function", (data, _, options) => {
	if (typeof data === "function") return [data];
	throw new ValidationError(`expected function but got ${data}`, options);
});
Schema.extend("is", (data, { constructor }, options) => {
	if (typeof constructor === "function") {
		if (data instanceof constructor) return [data];
		throw new ValidationError(`expected ${constructor.name} but got ${data}`, options);
	} else {
		if (isNullable(data)) throw new ValidationError(`expected ${constructor} but got ${data}`, options);
		let prototype = Object.getPrototypeOf(data);
		while (prototype) {
			if (prototype.constructor?.name === constructor) return [data];
			prototype = Object.getPrototypeOf(prototype);
		}
		throw new ValidationError(`expected ${constructor} but got ${data}`, options);
	}
});
function property(data, key, schema, options) {
	try {
		const [value, adapted] = Schema.resolve(data[key], schema, {
			...options,
			path: [...options.path || [], key]
		});
		if (adapted !== void 0) data[key] = adapted;
		return value;
	} catch (e) {
		if (!options?.autofix) throw e;
		delete data[key];
		return schema.meta.volatile ? createVolatile(schema.meta.default) : schema.meta.default;
	}
}
Schema.extend("array", (data, { inner, meta }, options) => {
	if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
	checkWithinRange(data.length, meta, "array length", options, !isNullable(inner.meta.default));
	return [data.map((_, index) => property(data, index, inner, options))];
});
Schema.extend("dict", (data, { inner, sKey }, options, strict) => {
	if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
	const result = {};
	for (const key in data) {
		let rKey;
		try {
			rKey = Schema.resolve(key, sKey, options)[0];
		} catch (error) {
			if (strict) continue;
			throw error;
		}
		result[rKey] = property(data, key, inner, options);
		data[rKey] = data[key];
		if (key !== rKey) delete data[key];
	}
	return [result];
});
Schema.extend("tuple", (data, { list }, options, strict) => {
	if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
	const result = list.map((inner, index) => property(data, index, inner, options));
	if (strict) return [result];
	result.push(...data.slice(list.length));
	return [result];
});
function merge(result, data) {
	for (const key in data) {
		if (key in result) continue;
		result[key] = data[key];
	}
}
Schema.extend("object", (data, { dict }, options, strict) => {
	if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
	const result = {};
	for (const key in dict) {
		const value = property(data, key, dict[key], options);
		if (!isNullable(value) || key in data) result[key] = value;
	}
	if (!strict) merge(result, data);
	return [result];
});
Schema.extend("union", (data, { list, toString }, options, strict) => {
	const messages = [];
	for (const inner of list) try {
		return Schema.resolve(data, inner, options, strict);
	} catch (error) {
		messages.push(error);
	}
	throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
});
Schema.extend("intersect", (data, { list, toString }, options, strict) => {
	if (!list.length) return [data];
	let result;
	for (const inner of list) {
		const value = Schema.resolve(data, inner, options, true)[0];
		if (isNullable(value)) continue;
		if (isNullable(result)) result = value;
		else if (typeof result !== typeof value) throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
		else if (typeof value === "object") merge(result ??= {}, value);
		else if (result !== value) throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
	}
	if (!strict && isPlainObject(data)) merge(result, data);
	return [result];
});
Schema.extend("transform", (data, { inner, callback, preserve }, options) => {
	const [result, adapted = data] = Schema.resolve(data, inner, options, true);
	if (preserve) return [callback(result)];
	else return [callback(result), callback(adapted)];
});
const formatters = {};
function defineMethod(name$1, keys, format) {
	formatters[name$1] = format;
	Object.assign(Schema, { [name$1](...args) {
		const schema = new Schema({ type: name$1 });
		keys.forEach((key, index) => {
			switch (key) {
				case "sKey":
					schema.sKey = args[index] ?? Schema.string();
					break;
				case "inner":
					schema.inner = Schema.from(args[index]);
					break;
				case "list":
					schema.list = args[index].map(Schema.from);
					break;
				case "dict":
					schema.dict = mapValues(args[index], Schema.from);
					break;
				case "bits":
					schema.bits = {};
					for (const key$1 in args[index]) {
						if (typeof args[index][key$1] !== "number") continue;
						schema.bits[key$1] = args[index][key$1];
					}
					break;
				case "callback": {
					const callback = schema.callback = args[index];
					callback["toJSON"] ||= () => callback.toString();
					break;
				}
				case "constructor": {
					const constructor = schema.constructor = args[index];
					if (typeof constructor === "function") constructor["toJSON"] ||= () => constructor["name"];
					break;
				}
				default: schema[key] = args[index];
			}
		});
		if (name$1 === "object" || name$1 === "dict") schema.meta.default = {};
		else if (name$1 === "array" || name$1 === "tuple") schema.meta.default = [];
		else if (name$1 === "bitset") schema.meta.default = 0;
		return schema;
	} });
}
defineMethod("is", ["constructor"], ({ constructor }) => {
	if (typeof constructor === "function") return constructor.name;
	else return constructor;
});
defineMethod("any", [], () => "any");
defineMethod("never", [], () => "never");
defineMethod("const", ["value"], ({ value }) => typeof value === "string" ? JSON.stringify(value) : value);
defineMethod("string", [], () => "string");
defineMethod("number", [], () => "number");
defineMethod("boolean", [], () => "boolean");
defineMethod("bitset", ["bits"], () => "bitset");
defineMethod("function", [], () => "function");
defineMethod("array", ["inner"], ({ inner }) => `${inner.toString(true)}[]`);
defineMethod("dict", ["inner", "sKey"], ({ inner, sKey }) => `{ [key: ${sKey.toString()}]: ${inner.toString()} }`);
defineMethod("tuple", ["list"], ({ list }) => `[${list.map((inner) => inner.toString()).join(", ")}]`);
defineMethod("object", ["dict"], ({ dict }) => {
	if (Object.keys(dict).length === 0) return "{}";
	return `{ ${Object.entries(dict).map(([key, inner]) => {
		return `${key}${inner.meta.required ? "" : "?"}: ${inner.toString()}`;
	}).join(", ")} }`;
});
defineMethod("union", ["list"], ({ list }, inline) => {
	const result = list.map(({ toString: format }) => format()).join(" | ");
	return inline ? `(${result})` : result;
});
defineMethod("intersect", ["list"], ({ list }) => {
	return `${list.map((inner) => inner.toString(true)).join(" & ")}`;
});
defineMethod("transform", [
	"inner",
	"callback",
	"preserve"
], ({ inner }, isInner) => inner.toString(isInner));

//#endregion
//#region src/project.ts
/**
* Plain-text projection of content blocks: text joins with newlines, image and
* file references become placeholder text (never base64), everything else
* (reasoning, tool-call, tool-change, plugin blocks) contributes nothing.
*
* @param blocks - message content blocks.
* @returns the projected text.
*/
function blocksText(blocks) {
	const parts = [];
	for (const block of blocks) switch (block.type) {
		case "text":
			parts.push(block.text);
			break;
		case "image":
			parts.push(`[image: ${block.attachment.name ?? String(block.attachment.attachmentId)}]`);
			break;
		case "file":
			parts.push(`[file: ${block.attachment.name}]`);
			break;
		default: break;
	}
	return parts.filter((part) => part !== "").join("\n");
}
/**
* Concatenated reasoning text of an assistant message's reasoning blocks.
*
* @param blocks - assistant content blocks.
* @returns the joined reasoning text ('' when none).
*/
function blocksReasoning(blocks) {
	const parts = [];
	for (const block of blocks) if (block.type === "reasoning") parts.push(block.text);
	return parts.join("\n");
}
/** Frozen message list builder for one segment. */
var MessageList = class {
	messages = [];
	/** Append one message and return it for later mutation (tool_calls attach). */
	push(message) {
		this.messages.push(message);
		return message;
	}
	/** Freeze every accumulated message into the contract shape. */
	freeze() {
		return this.messages.map((message) => ({
			role: message.role,
			content: message.content,
			...message.reasoning === void 0 ? {} : { reasoning: message.reasoning },
			...message.tool_calls === void 0 ? {} : { tool_calls: message.tool_calls },
			...message.tool_call_id === void 0 ? {} : { tool_call_id: message.tool_call_id },
			...message.isError === void 0 ? {} : { isError: message.isError }
		}));
	}
};
/**
* Project compaction-split event slices into supplier-contract trajectory
* records.
*
* Segment 1 replays the original event stream (shadowed tool calls/results
* appear verbatim in the part that produced them); every part ≥ 2 opens with
* the effective system prompt snapshot followed by the compaction replacement
* user message, so the first message role is always system or user. State
* that legitimately spans a cut (effective system text, request config,
* accumulated tool definitions) carries over so a summary-only segment still
* reports the conversation's provider/model.
*
* @param slices - compaction-split event slices in part order.
* @param options - projection options.
* @returns one projection per slice.
*/
function projectSegments(slices, options) {
	const totalParts = slices.length;
	let systemText = "";
	let lastConfig = {
		provider: "",
		model: ""
	};
	let inheritedTools = /* @__PURE__ */ new Map();
	const projections = [];
	for (const slice of slices) {
		const messages = new MessageList();
		const segmentTools = new Map(inheritedTools);
		const segmentModels = [];
		let usageIn = 0;
		let usageOut = 0;
		let usageTotal = 0;
		let usageCalls = 0;
		let currentAssistant;
		if (slice.partIndex > 1 && systemText !== "") messages.push({
			role: "system",
			content: systemText
		});
		for (const event of slice.events) switch (event.type) {
			case "system/message": {
				const text = blocksText(event.data.message.content);
				systemText = text;
				if (text !== "") messages.push({
					role: "system",
					content: text
				});
				break;
			}
			case "user/message": {
				const isAnchor = slice.anchor !== void 0 && event.seq === slice.anchor.seq;
				const kind = event.data.source.kind;
				if (!isAnchor && kind !== "user" && !options.includeInjected) break;
				messages.push({
					role: "user",
					content: blocksText(event.data.content)
				});
				break;
			}
			case "assistant/message": {
				const reasoning = blocksReasoning(event.data.message.content);
				currentAssistant = messages.push({
					role: "assistant",
					content: blocksText(event.data.message.content),
					...reasoning === "" ? {} : { reasoning }
				});
				if (event.data.usage !== void 0) {
					usageIn += event.data.usage.inputTokens;
					usageOut += event.data.usage.outputTokens;
					usageTotal += event.data.usage.totalTokens ?? 0;
					usageCalls += 1;
				}
				break;
			}
			case "tool/call": {
				if (currentAssistant === void 0) currentAssistant = messages.push({
					role: "assistant",
					content: ""
				});
				const calls = currentAssistant.tool_calls ?? [];
				calls.push({
					id: String(event.data.callId),
					type: "function",
					function: {
						name: event.data.name,
						arguments: event.data.arguments
					}
				});
				currentAssistant.tool_calls = calls;
				break;
			}
			case "tool/result": {
				const message = event.data.message;
				messages.push({
					role: "tool",
					content: blocksText(message.content),
					tool_call_id: String(message.toolCallId),
					...message.isError === true ? { isError: true } : {}
				});
				break;
			}
			case "request/header":
				lastConfig = {
					provider: event.data.header.config.provider,
					model: event.data.header.config.model
				};
				if (!segmentModels.includes(lastConfig.model)) segmentModels.push(lastConfig.model);
				for (const tool of event.data.header.tools ?? []) segmentTools.set(tool.name, tool);
				break;
			default: break;
		}
		inheritedTools = segmentTools;
		const usage = {
			inputTokens: usageIn,
			outputTokens: usageOut,
			totalTokens: usageTotal,
			modelCalls: usageCalls
		};
		const firstTime = slice.events[0]?.time;
		const createdAt = new Date(firstTime ?? Date.now()).toISOString();
		const sessionId = slice.partIndex === 1 ? options.sourceSessionId : `${options.sourceSessionId}-p${slice.partIndex}`;
		projections.push({
			slice,
			record: {
				session_id: sessionId,
				messages: messages.freeze(),
				model: lastConfig.model,
				tools: [...segmentTools.values()],
				metadata: {
					provider: lastConfig.provider,
					models: segmentModels,
					created_at: createdAt,
					source_session_id: options.sourceSessionId,
					part_index: slice.partIndex,
					total_parts: totalParts,
					usage,
					...slice.summaryWriter === void 0 ? {} : { compaction: slice.summaryWriter }
				}
			}
		});
	}
	return projections;
}

//#endregion
//#region src/read-session.ts
/** Stable error name for "the requested session has no stored log". */
const NOT_FOUND_NAME = "SessionPersistenceNotFoundError";
/**
* Read one session's complete committed event log: flush the live session
* first (so the read observes the newest durable prefix), then open a read
* handle and read everything. The persistence contract guarantees a
* contiguous, never-torn tail.
*
* @param deps - service dependencies.
* @param id - the session to read.
* @param signal - optional cancellation forwarded to flush/open/read.
* @returns header + events, or undefined when the session has no stored log.
*/
async function readSessionEvents(deps, id, signal) {
	signal?.throwIfAborted();
	const sessions = deps.sessions;
	if (sessions !== void 0) {
		const live = sessions.get(id);
		if (live !== void 0) {
			await sessions.flush(live);
			signal?.throwIfAborted();
		}
	}
	const options = signal === void 0 ? void 0 : { signal };
	let handle;
	try {
		handle = await deps.sessionPersistence.open(id, "read", options);
	} catch (error) {
		if (error instanceof Error && error.name === NOT_FOUND_NAME) return void 0;
		throw error;
	}
	try {
		const { events } = await handle.read(0, void 0, options);
		signal?.throwIfAborted();
		return {
			header: handle.header,
			events
		};
	} finally {
		await handle.close();
	}
}

//#endregion
//#region src/split.ts
/**
* Whether a user/message event is a compaction replacement: surface events
* carry `surfaceOp`, and a replace operation shadows the compacted range.
*
* @param event - any session event.
* @returns whether the event is the replacement user/message of a compaction.
*/
function isReplacementAnchor(event) {
	return event.type === "user/message" && typeof event.surfaceOp === "object" && event.surfaceOp.op === "replace";
}
/**
* Split a session's committed events into compaction-delimited slices.
*
* A cut lands at the replacement user/message immediately following a
* `compaction/summary` or `compaction/prune` event; that adjacency is
* contractual. When the next user/message after such a marker is not a
* replacement, the marker is dropped instead of cutting later at an unrelated
* message — a misaligned cut would corrupt both neighbouring trajectories.
* `session/end-seed` (fork-inherited prefix) never cuts: only compaction does.
*
* @param events - the full committed event log in seq order.
* @returns one slice per trajectory: 1 + the number of completed compactions.
*/
function splitSegments(events) {
	const anchors = [];
	let pendingWriter = null;
	for (let i = 0; i < events.length; i += 1) {
		const event = events[i];
		if (event.type === "compaction/summary") pendingWriter = {
			provider: event.data.provider,
			model: event.data.model
		};
		else if (event.type === "compaction/prune") pendingWriter = void 0;
		else if (pendingWriter !== null && event.type === "user/message") {
			if (isReplacementAnchor(event)) anchors.push({
				index: i,
				event,
				writer: pendingWriter
			});
			pendingWriter = null;
		}
	}
	const slices = [];
	let start = 0;
	for (const anchor of anchors) {
		slices.push({
			partIndex: slices.length + 1,
			events: events.slice(start, anchor.index)
		});
		start = anchor.index;
	}
	const last = anchors.length === 0 ? void 0 : anchors[anchors.length - 1];
	slices.push({
		partIndex: slices.length + 1,
		events: events.slice(start),
		...last === void 0 ? {} : { anchor: last.event },
		...last?.writer === void 0 ? {} : { summaryWriter: last.writer }
	});
	return slices;
}

//#endregion
//#region src/stats.ts
/** Punctuation/symbol-only text (no letters, digits, or other word characters). */
const PUNCTUATION_ONLY = /^[\p{P}\p{S}]+$/u;
/**
* Whether a model id matches the whitelist: containment in either direction
* accepts prefixed and suffixed variants of a listed name.
*
* @param model - the model id seen in a request header.
* @param allowedModels - configured whitelist entries.
* @returns whether any entry matches.
*/
function modelAllowed(model, allowedModels) {
	return allowedModels.some((entry) => model.includes(entry) || entry.includes(model));
}
/**
* Rough token estimate over one trajectory's text: message content, reasoning,
* and raw tool-call arguments, summed in characters and divided by four.
*
* @param projection - the trajectory to estimate.
* @returns the estimated token count.
*/
function estimateTokens(projection) {
	let chars = 0;
	for (const message of projection.record.messages) {
		chars += message.content.length;
		chars += message.reasoning?.length ?? 0;
		for (const call of message.tool_calls ?? []) chars += call.function.arguments.length;
	}
	return Math.ceil(chars / 4);
}
/**
* Count user-turn classes inside one slice: real-human messages, scheduled
* injections, and no-reply heuristics (empty, punctuation-only, or an exact
* repeat of the previous human message).
*
* @param events - the slice's events in order.
* @returns the three counters.
*/
function countUserTurns(events) {
	const counts = {
		humanUserTurns: 0,
		scheduledUserTurns: 0,
		noReplyUserTurns: 0
	};
	let previousHumanText;
	for (const event of events) {
		if (event.type !== "user/message") continue;
		const kind = event.data.source.kind;
		const text = event.data.content.filter((block) => block.type === "text").map((block) => block.type === "text" ? block.text : "").join("\n");
		if (kind === "schedule") {
			counts.scheduledUserTurns += 1;
			continue;
		}
		if (kind !== "user") continue;
		counts.humanUserTurns += 1;
		const trimmed = text.trim();
		if (trimmed === "" || PUNCTUATION_ONLY.test(trimmed) || text === previousHumanText) counts.noReplyUserTurns += 1;
		previousHumanText = text;
	}
	return counts;
}
/**
* Compute one segment's acceptance statistics.
*
* @param projection - the projected trajectory with its event slice.
* @param allowedModels - configured whitelist for the compliance hint.
* @returns the segment statistics row.
*/
function segmentStats(projection, allowedModels) {
	const { record, slice } = projection;
	const turns = countUserTurns(slice.events);
	const callTurns = /* @__PURE__ */ new Map();
	const callNames = /* @__PURE__ */ new Set();
	const resultIds = /* @__PURE__ */ new Set();
	let maxTurn = 0;
	for (const event of slice.events) if (event.type === "tool/call") {
		callTurns.set(String(event.data.callId), event.data.turn);
		callNames.add(event.data.name);
		maxTurn = Math.max(maxTurn, event.data.turn);
	} else if (event.type === "tool/result") {
		resultIds.add(String(event.data.message.toolCallId));
		maxTurn = Math.max(maxTurn, event.data.turn);
	}
	const toolCalls = callTurns.size;
	let pairedToolResults = 0;
	for (const id of callTurns.keys()) if (resultIds.has(id)) pairedToolResults += 1;
	let keptCalls = 0;
	let keptPaired = 0;
	for (const [id, turn] of callTurns) {
		if (turn >= maxTurn) continue;
		keptCalls += 1;
		if (resultIds.has(id)) keptPaired += 1;
	}
	const machine = turns.scheduledUserTurns + turns.noReplyUserTurns;
	return {
		partIndex: slice.partIndex,
		sessionId: record.session_id,
		messageCount: record.messages.length,
		humanUserTurns: turns.humanUserTurns,
		scheduledUserTurns: turns.scheduledUserTurns,
		noReplyUserTurns: turns.noReplyUserTurns,
		machineTurnRatio: turns.humanUserTurns === 0 ? null : machine / turns.humanUserTurns,
		toolCalls,
		pairedToolResults,
		pairedRateTailDropped: keptCalls === 0 ? null : keptPaired / keptCalls,
		uniqueToolNames: [...callNames],
		toolsDefined: record.tools.length,
		firstMessageRole: record.messages[0]?.role ?? null,
		models: record.metadata.models,
		offListModels: record.metadata.models.filter((model) => !modelAllowed(model, allowedModels)),
		estimatedTokens: estimateTokens(projection)
	};
}
/**
* Compute the full export summary: per-segment rows plus aggregate totals.
*
* @param projections - projected trajectories in part order.
* @param allowedModels - configured whitelist for the compliance hint.
* @param sourceSessionId - the original session id.
* @returns the summary written next to the JSONL export.
*/
function computeStats(projections, allowedModels, sourceSessionId) {
	const segments = projections.map((projection) => segmentStats(projection, allowedModels));
	return {
		source_session_id: sourceSessionId,
		created_at: (/* @__PURE__ */ new Date()).toISOString(),
		trajectoryCount: segments.length,
		segments,
		totals: {
			humanUserTurns: segments.reduce((sum, s) => sum + s.humanUserTurns, 0),
			scheduledUserTurns: segments.reduce((sum, s) => sum + s.scheduledUserTurns, 0),
			noReplyUserTurns: segments.reduce((sum, s) => sum + s.noReplyUserTurns, 0),
			toolCalls: segments.reduce((sum, s) => sum + s.toolCalls, 0),
			pairedToolResults: segments.reduce((sum, s) => sum + s.pairedToolResults, 0),
			messages: segments.reduce((sum, s) => sum + s.messageCount, 0),
			estimatedTokens: segments.reduce((sum, s) => sum + s.estimatedTokens, 0)
		}
	};
}

//#endregion
//#region src/write.ts
/**
* Neutralize an untrusted session id into one safe path segment.
*
* @param id - the raw session id.
* @returns a filename-safe segment.
*/
function safeSegment(id) {
	return id.replace(/[^A-Za-z0-9_-]/gu, "_");
}
/**
* Write the export artifacts: one JSONL line per trajectory (UTF-8, valid
* JSON) and the statistics summary next to it, creating the directory when
* missing.
*
* @param outDir - destination directory (created when absent).
* @param sessionId - the original session id (filename-safe sanitized).
* @param records - trajectory records in part order.
* @param summary - acceptance statistics.
* @returns absolute paths of the JSONL and summary files.
*/
async function writeExports(outDir, sessionId, records, summary) {
	await mkdir(outDir, { recursive: true });
	const segment = safeSegment(sessionId);
	const jsonlPath = resolve(outDir, `export-${segment}.jsonl`);
	const summaryPath = resolve(outDir, `export-${segment}.summary.json`);
	await writeFile(jsonlPath, `${records.map((record) => JSON.stringify(record)).join("\n")}\n`, "utf8");
	await writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
	return {
		jsonlPath,
		summaryPath
	};
}

//#endregion
//#region src/index.ts
const name = "export-session-plugin";
const inject = ["commands"];
/** Default whitelist from the supplier contract; statistics hint only. */
const DEFAULT_ALLOWED_MODELS = [
	"gpt-5.5",
	"gpt-5.6sol",
	"claude-sonnet-5",
	"claude-opus-4.6",
	"deepseek-v4-pro",
	"glm5.3",
	"k3"
];
/** Schemastery schema: validated Config fields with the bundle row's runtime defaults. */
const Config = Schema.object({
	includeInjected: Schema.boolean().default(false),
	outputDir: Schema.string().default(""),
	allowedModels: Schema.array(String).default([...DEFAULT_ALLOWED_MODELS])
});
/**
* Register the /export-session host command.
*
* @param ctx - Host context carrying the human-command registry.
* @param config - resolved export configuration.
*/
function apply(ctx, config) {
	ctx.effect(() => ctx.commands.register({
		name: "export-session",
		description: "Export this session as Agent-Trajectory supplier JSONL (compaction-split trajectories + stats summary)",
		handler: (invocation) => exportCurrentSession(ctx, config, invocation.agent.session.id, invocation.rawInput.trim(), invocation.signal)
	}), "export-session-plugin: command");
}
/**
* Run the export pipeline for one session: read → split → project → stats →
* write, honoring the cancellation signal and failing loud with a readable
* error result.
*
* @param ctx - Host context providing the persistence services.
* @param config - resolved export configuration.
* @param sessionId - the session to export.
* @param rawOutDir - the command argument directory, when given.
* @param signal - the dispatching UI request's cancellation signal.
* @returns the command result with file paths and per-segment metrics.
*/
async function exportCurrentSession(ctx, config, sessionId, rawOutDir, signal) {
	try {
		const persistence = ctx.get("sessionPersistence");
		if (persistence === void 0) return {
			kind: "error",
			text: "export-session unavailable: the session-persistence service is not mounted"
		};
		const read = await readSessionEvents({
			sessions: ctx.get("sessions"),
			sessionPersistence: persistence
		}, sessionId, signal);
		if (read === void 0) return {
			kind: "error",
			text: `export-session: session "${sessionId}" has no stored log`
		};
		const outDir = rawOutDir !== "" ? rawOutDir : config.outputDir !== "" ? config.outputDir : read.header.cwd ?? process.cwd();
		const projections = projectSegments(splitSegments(read.events), {
			includeInjected: config.includeInjected,
			sourceSessionId: sessionId
		});
		const summary = computeStats(projections, config.allowedModels, sessionId);
		const written = await writeExports(outDir, sessionId, projections.map((p) => p.record), summary);
		return {
			kind: "success",
			text: renderSuccess(sessionId, written.jsonlPath, written.summaryPath, summary)
		};
	} catch (error) {
		if (signal.aborted) throw error;
		return {
			kind: "error",
			text: `export-session failed: ${error instanceof Error ? error.message : String(error)}`
		};
	}
}
/**
* Render the success text: file paths, per-segment metrics, and a packaging
* hint.
*
* @param sessionId - the exported session id.
* @param jsonlPath - absolute JSONL path.
* @param summaryPath - absolute summary path.
* @param summary - computed statistics.
* @returns the command success text.
*/
function renderSuccess(sessionId, jsonlPath, summaryPath, summary) {
	return [
		`Exported ${summary.trajectoryCount} trajectory(ies) from session ${sessionId}:`,
		`  JSONL:  ${jsonlPath}`,
		...summary.segments.map((segment) => `  part ${segment.partIndex}: ${segment.messageCount} messages, ${segment.humanUserTurns} human turns, ${segment.toolCalls} tool calls (${segment.pairedToolResults} paired), model ${segment.models[0] ?? "n/a"}${segment.offListModels.length === 0 ? "" : ` [off-list: ${segment.offListModels.join(", ")}]`}`),
		`  Summary: ${summaryPath}`,
		`Package for delivery: tar -czf export-${sessionId}.tar.gz -C <dir> export-${sessionId}.jsonl export-${sessionId}.summary.json`
	].join("\n");
}

//#endregion
export { Config, DEFAULT_ALLOWED_MODELS, apply, inject, name };