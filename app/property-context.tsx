"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { listProperties } from "../lib/records";
import { propertyPath, type Property } from "../lib/property";

export function usePropertyContext() {
  const search = useSearchParams();
  const requestedId = search.get("property") ?? "";
  const reportId = search.get("report") ?? "";
  const [properties, setProperties] = useState<Property[]>([]);
  const [selectedId, setSelectedId] = useState(requestedId);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => { setSelectedId(requestedId); }, [requestedId]);
  useEffect(() => {
    listProperties().then(setProperties).catch(() => {}).finally(() => setLoaded(true));
  }, []);

  const property = properties.find(item => item.id === selectedId);
  function rememberLinkedProperty(id: string, name: string) {
    setSelectedId(id);
    setProperties(previous => previous.some(item => item.id === id) ? previous : [{ id, name, updatedAt: Date.now() }, ...previous]);
  }

  return { properties, property, requestedId, reportId, loaded, setSelectedId, rememberLinkedProperty };
}

export function SharedPropertyPicker({ properties, property, disabled, select, missing }: {
  properties: Property[];
  property?: Property;
  disabled: boolean;
  select: (id: string) => void;
  missing: boolean;
}) {
  return <>
    {properties.length > 0 && <label className="field-label mt-2 block">
      关联房源档案
      <select className="field" value={property?.id ?? ""} disabled={disabled} onChange={event => select(event.target.value)}>
        <option value="">保存时新建房源档案</option>
        {properties.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>}
    {property && <Link className="plain mt-2 text-xs text-accent" href={propertyPath(property.id)}>返回{property.name}的房源档案 <ArrowUpRight size={14} /></Link>}
    {missing && <p className="alert">该房源档案在此浏览器中不可用，可以重新选择关联房源。</p>}
  </>;
}
