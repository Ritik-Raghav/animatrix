import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ttsProvidersQuery, ttsRegistryQuery, voiceSetupQuery } from "../voice-api";
import { Notice } from "./notice";
import { DefaultVoice } from "./voice-default";
import { LocalVoice } from "./local-voice";
import { Pronunciations, VoiceProfileSection } from "./voice-dictionary";
import { VoiceProviders } from "./voice-providers";

/** Voice (F05): providers, the default voice, pronunciation and the voice profile. */
export function VoiceTab() {
  const registry = useQuery(ttsRegistryQuery);
  const providers = useQuery(ttsProvidersQuery);
  const setup = useQuery(voiceSetupQuery);
  const failed = registry.error ?? providers.error ?? setup.error;

  if (failed)
    return (
      <Notice
        tone="error"
        action={
          <Button
            size="sm"
            onClick={() => {
              void registry.refetch();
              void providers.refetch();
              void setup.refetch();
            }}
          >
            Try again
          </Button>
        }
      >
        Voice settings didn't load. {failed.message}
      </Notice>
    );
  if (!registry.data || !providers.data || !setup.data)
    return (
      <div className="grid gap-4" aria-busy="true" aria-label="Loading voice settings">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-40" />
      </div>
    );

  return (
    <div className="grid gap-14">
      <VoiceProviders registry={registry.data} providers={providers.data.providers} />
      <LocalVoice />
      <DefaultVoice
        // Start fresh when the saved voice or the connections change.
        key={`${setup.data.voice?.providerId}:${setup.data.voice?.voiceId}:${providers.data.providers.map((p) => p.id).join()}`}
        registry={registry.data}
        providers={providers.data.providers}
        setup={setup.data}
      />
      <Pronunciations entries={setup.data.pronunciations} />
      <VoiceProfileSection profile={setup.data.profile} />
    </div>
  );
}
