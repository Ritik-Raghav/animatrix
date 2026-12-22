import { channelProfileSchema, type UpdateChannelBody } from "@animatrix/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiSend } from "@/lib/api";

const PATH = "/api/v1/workspaces/current/channel";
const key = ["channel"];

export const channelQuery = queryOptions({
  queryKey: key,
  queryFn: ({ signal }) => apiGet(PATH, channelProfileSchema, { signal }),
});

export function useSaveChannel() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateChannelBody) => apiSend("PUT", PATH, channelProfileSchema, body),
    onSuccess: async (profile) => {
      client.setQueryData(key, profile);
      // The script checks read the same pace, spelling and length.
      await client.invalidateQueries({ queryKey: ["script", "settings"] });
    },
  });
}
