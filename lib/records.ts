import type { Comparison } from "./comparison";
import type { ContractRecord } from "./contract";
import type { MatchWorkspace } from "./matching";
import type { MatchSnapshot, Property } from "./property";

async function openRecords() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("wenzhu", 4);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("reports")) database.createObjectStore("reports", { keyPath: "id" });
      if (!database.objectStoreNames.contains("contracts")) database.createObjectStore("contracts", { keyPath: "id" });
      if (!database.objectStoreNames.contains("matching")) database.createObjectStore("matching", { keyPath: "id" });
      if (!database.objectStoreNames.contains("properties")) database.createObjectStore("properties", { keyPath: "id" });
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(request.error);
  });
}

async function withRecords<T>(
  storeName: "reports" | "contracts" | "matching" | "properties",
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const database = await openRecords();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = operation(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export const listRecords = () => withRecords<Comparison[]>("reports", "readonly", store => store.getAll());
export const getRecord = (id: string) => withRecords<Comparison | undefined>("reports", "readonly", store => store.get(id));
export const saveRecord = (record: Comparison) => savePropertyReport("reports", record);
export const deleteRecord = (id: string) => withRecords("reports", "readwrite", store => store.delete(id));

export const listContractRecords = () => withRecords<ContractRecord[]>("contracts", "readonly", store => store.getAll());
export const getContractRecord = (id: string) => withRecords<ContractRecord | undefined>("contracts", "readonly", store => store.get(id));
export const saveContractRecord = (record: ContractRecord) => savePropertyReport("contracts", record);
export const deleteContractRecord = (id: string) => withRecords("contracts", "readwrite", store => store.delete(id));

export const getMatchWorkspace = () => withRecords<MatchWorkspace | undefined>("matching", "readonly", store => store.get("current"));
export const saveMatchWorkspace = (workspace: MatchWorkspace) => withRecords("matching", "readwrite", store => store.put(workspace));
export const deleteMatchWorkspace = () => withRecords("matching", "readwrite", store => store.delete("current"));

export const listProperties = () => withRecords<Property[]>("properties", "readonly", store => store.getAll());
export const getProperty = (id: string) => withRecords<Property | undefined>("properties", "readonly", store => store.get(id));

export function saveMatchedProperty(match: MatchSnapshot) {
  const { id, name } = match.candidate;
  return withRecords("properties", "readwrite", store => store.put({ id, name, match, updatedAt: Date.now() } satisfies Property));
}

export async function deletePropertyArchive(id: string) {
  const database = await openRecords();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(["properties", "reports", "contracts"], "readwrite");
      transaction.objectStore("properties").delete(id);
      for (const name of ["reports", "contracts"]) {
        const request = transaction.objectStore(name).openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          if (cursor.value.propertyId === id) cursor.delete();
          cursor.continue();
        };
      }
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

async function savePropertyReport<T extends Comparison | ContractRecord>(name: "reports" | "contracts", record: T): Promise<T> {
  const database = await openRecords();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(["properties", name], "readwrite");
      const properties = transaction.objectStore("properties");
      const propertyId = record.propertyId ?? record.id;
      const request = properties.get(propertyId);
      let saved: T;
      request.onsuccess = () => {
        const existing: Property | undefined = request.result;
        if (record.propertyId && !existing) {
          transaction.abort();
          return;
        }
        const savedAt = Date.now();
        const property = { ...existing, id: propertyId, name: existing?.name ?? record.property, updatedAt: savedAt };
        saved = { ...record, property: property.name, propertyId, savedAt };
        properties.put(property);
        transaction.objectStore(name).put(saved);
      };
      transaction.oncomplete = () => resolve(saved);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
