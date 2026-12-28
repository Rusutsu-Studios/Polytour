import { type ComponentProps, useEffect, useState } from "react";
import type { PublicState } from "../../shared/engine/index.js";
import { director } from "../director/director.js";
import { stillPlayer } from "../director/stills.js";
import BoardFallback from "./BoardFallback.js";

/**
 * The flat board of a match. It takes the place of the 3D scene in the Director's
 * queue, or everything would be over before anybody could follow it.
 */
export default function MatchFallback({
  state,
  ...props
}: ComponentProps<typeof BoardFallback> & { state: PublicState }) {
  const [picture, setPicture] = useState<PublicState | null>(null);
  useEffect(() => {
    const pictures = stillPlayer(setPicture);
    return director.register({
      animate: pictures.play,
      cancel: pictures.stop,
      snap: () => setPicture(null),
    });
  }, []);
  return <BoardFallback {...props} state={picture ?? state} />;
}
