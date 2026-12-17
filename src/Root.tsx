import React from "react";
import { Composition, registerRoot } from "remotion";
import { BridgeShort, BRIDGE_FRAMES } from "./videos/bridge_world/Bridge";
import { OfficeShort, OFFICE_FRAMES } from "./videos/office/Office";
import { StoreShort, STORE_FRAMES } from "./videos/store/Store";

const Root: React.FC = () => (
  <>
    <Composition id="BridgeShort" component={BridgeShort} durationInFrames={BRIDGE_FRAMES} fps={30} width={1080} height={1920} />
    <Composition id="OfficeShort" component={OfficeShort} durationInFrames={OFFICE_FRAMES} fps={30} width={1080} height={1920} />
    <Composition id="StoreShort" component={StoreShort} durationInFrames={STORE_FRAMES} fps={30} width={1080} height={1920} />
  </>
);
registerRoot(Root);
