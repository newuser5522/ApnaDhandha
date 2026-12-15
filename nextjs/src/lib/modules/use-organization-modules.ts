"use client";

import { useEffect, useState } from "react";
import { defaultModules, moduleCatalog } from "./catalog";

type ModuleSettings = Record<string, boolean>;

const moduleSettingsChangedEvent = "apnadhandha:module-settings-changed";

export function organizationModuleStorageKey(orgSlug: string): string {
  return `apnadhandha:${orgSlug}:modules:v1`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isModuleSettings(value: unknown): value is ModuleSettings {
  return (
    isRecord(value) &&
    moduleCatalog.every(
      (moduleDefinition) =>
        typeof value[moduleDefinition.key] === "boolean",
    )
  );
}

function readModuleSettings(orgSlug: string): ModuleSettings {
  const saved = window.localStorage.getItem(organizationModuleStorageKey(orgSlug));
  if (!saved) return { ...defaultModules };

  const parsed: unknown = JSON.parse(saved);
  if (!isRecord(parsed)) {
    throw new Error("Saved module preferences are not a valid object.");
  }

  const settings = { ...defaultModules };
  for (const moduleDefinition of moduleCatalog) {
    if (!Object.prototype.hasOwnProperty.call(parsed, moduleDefinition.key)) {
      continue;
    }
    const value = parsed[moduleDefinition.key];
    if (typeof value !== "boolean") {
      throw new Error(
        `Saved preference for ${moduleDefinition.name} is invalid.`,
      );
    }
    settings[moduleDefinition.key] = value;
  }
  return settings;
}

export function useOrganizationModules(orgSlug: string) {
  const [enabled, setEnabled] = useState<ModuleSettings>({ ...defaultModules });
  const [loadedOrgSlug, setLoadedOrgSlug] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const storageKey = organizationModuleStorageKey(orgSlug);
  const isLoaded = loadedOrgSlug === orgSlug;

  useEffect(() => {
    const loadSettings = () => {
      try {
        setEnabled(readModuleSettings(orgSlug));
        setLoadError(null);
      } catch (error) {
        console.error("Could not load saved module preferences.", error);
        setEnabled({ ...defaultModules });
        setLoadError(
          "Could not load saved module preferences. Check browser storage, then change a setting to save fresh preferences.",
        );
      } finally {
        setLoadedOrgSlug(orgSlug);
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === storageKey) loadSettings();
    };

    const handleModuleSettingsChanged = (event: Event) => {
      const detail: unknown =
        event instanceof CustomEvent ? event.detail : undefined;
      if (
        !isRecord(detail) ||
        detail.orgSlug !== orgSlug ||
        !isModuleSettings(detail.enabled)
      ) {
        return;
      }
      setEnabled(detail.enabled);
      setLoadError(null);
      setLoadedOrgSlug(orgSlug);
    };

    loadSettings();
    window.addEventListener("storage", handleStorage);
    window.addEventListener(
      moduleSettingsChangedEvent,
      handleModuleSettingsChanged,
    );

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(
        moduleSettingsChangedEvent,
        handleModuleSettingsChanged,
      );
    };
  }, [orgSlug, storageKey]);

  const save = (settings: ModuleSettings) => {
    window.localStorage.setItem(storageKey, JSON.stringify(settings));
    setEnabled(settings);
    setLoadError(null);
    setLoadedOrgSlug(orgSlug);
    window.dispatchEvent(
      new CustomEvent(moduleSettingsChangedEvent, {
        detail: { orgSlug, enabled: settings },
      }),
    );
  };

  return {
    enabled: isLoaded ? enabled : { ...defaultModules },
    save,
    isLoaded,
    loadError: isLoaded ? loadError : null,
  };
}
