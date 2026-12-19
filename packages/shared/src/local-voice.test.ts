import { describe, expect, it } from "vitest";
import { localVoiceVerdict } from "./tts";

const rtx = { vendor: "nvidia", name: "GeForce RTX 3050 6GB Laptop GPU", vramMb: 6144 };
const base = { gpu: rtx, freeDiskMb: 40_000, envInstalled: false, missingModelsGb: 5.9, canBuildEnv: true }; // prettier-ignore

describe("whether this computer should run the voice itself", () => {
  it("is ready when the environment and both models are here, whatever the card", () => {
    expect(localVoiceVerdict({ ...base, gpu: null, envInstalled: true, missingModelsGb: 0 })).toMatchObject({ verdict: "ready", needGb: 0 }); // prettier-ignore
  });

  it("offers to install on a 6 GB NVIDIA card, counting what's missing", () => {
    expect(localVoiceVerdict(base)).toMatchObject({ verdict: "install", needGb: 13.5 });
    expect(localVoiceVerdict({ ...base, envInstalled: true, missingModelsGb: 1.6 })).toMatchObject({ verdict: "install", needGb: 1.6 }); // prettier-ignore
  });

  it("recommends a cloud voice without an NVIDIA card or with too little graphics memory", () => {
    expect(localVoiceVerdict({ ...base, gpu: null }).verdict).toBe("cloud");
    expect(localVoiceVerdict({ ...base, gpu: { vendor: "apple", name: "M3", vramMb: 16_000 } }).verdict).toBe("cloud"); // prettier-ignore
    const small = localVoiceVerdict({ ...base, gpu: { ...rtx, name: "GTX 1650", vramMb: 4096 } });
    expect(small).toMatchObject({ verdict: "cloud" });
    expect(small.reason).toContain("the GTX 1650 has 4.0 GB");
  });

  it("asks for uv when nothing can build the environment, and for disk space", () => {
    expect(localVoiceVerdict({ ...base, canBuildEnv: false }).verdict).toBe("no_python");
    expect(localVoiceVerdict({ ...base, canBuildEnv: false, envInstalled: true }).verdict).toBe("install"); // prettier-ignore
    const full = localVoiceVerdict({ ...base, freeDiskMb: 10_000 });
    expect(full).toMatchObject({ verdict: "no_space" });
    expect(full.reason).toContain("about 16 GB free");
  });
});
