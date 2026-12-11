import React, { useEffect, useState } from 'react';
import { SignatureImageAssetConfig, SignatureStampSetting } from '../types/domain';
import {
  computeSignatureBoxMm,
  createDefaultSignatureStampSetting,
  ProcessedSignatureAsset,
  processSignatureStampAsset,
} from '../utils/signatureImage';

export interface ProcessedSignatureBundle {
  principal: ProcessedSignatureAsset | null;
  curriculumManager: ProcessedSignatureAsset | null;
  stamp: ProcessedSignatureAsset | null;
}

export function useProcessedSignatureAssets(
  setting: SignatureStampSetting | null | undefined
): ProcessedSignatureBundle {
  const [bundle, setBundle] = useState<ProcessedSignatureBundle>({
    principal: null,
    curriculumManager: null,
    stamp: null,
  });

  const resolved = setting ?? createDefaultSignatureStampSetting();
  const isDigital = resolved.mode === 'digital';

  useEffect(() => {
    let active = true;
    if (!isDigital) {
      setBundle({ principal: null, curriculumManager: null, stamp: null });
      return () => {
        active = false;
      };
    }

    void Promise.all([
      processSignatureStampAsset(resolved.principalSignature),
      processSignatureStampAsset(resolved.curriculumManagerSignature),
      processSignatureStampAsset(resolved.schoolStamp),
    ])
      .then(([principal, curriculumManager, stamp]) => {
        if (active) {
          setBundle({ principal, curriculumManager, stamp });
        }
      })
      .catch(() => {
        if (active) {
          setBundle({ principal: null, curriculumManager: null, stamp: null });
        }
      });

    return () => {
      active = false;
    };
  }, [
    isDigital,
    resolved.principalSignature,
    resolved.curriculumManagerSignature,
    resolved.schoolStamp,
  ]);

  return bundle;
}

interface ReportSignatureSlotProps {
  slot: 'principal' | 'curriculumManager';
  setting: SignatureStampSetting | null | undefined;
  processed: ProcessedSignatureBundle;
  includeStampOnPrincipal?: boolean;
}

export const ReportSignatureSlot: React.FC<ReportSignatureSlotProps> = ({
  slot,
  setting,
  processed,
  includeStampOnPrincipal = true,
}) => {
  if (!setting || setting.mode !== 'digital') {
    return null;
  }

  const renderOverlayImage = (
    config: SignatureImageAssetConfig,
    asset: ProcessedSignatureAsset | null,
    kind: 'signature' | 'stamp',
    alt: string,
    zClass: string
  ) => {
    if (!asset) return null;
    const box = computeSignatureBoxMm(config, asset.aspectRatio, kind);
    return (
      <img
        src={asset.previewDataUrl}
        alt={alt}
        draggable={false}
        className={`absolute left-1/2 top-1/2 max-w-none pointer-events-none select-none object-contain ${zClass}`}
        style={{
          width: `${box.widthMm.toFixed(2)}mm`,
          height: `${box.heightMm.toFixed(2)}mm`,
          opacity: kind === 'stamp' ? config.opacity / 100 : 1,
          transform: `translate(calc(-50% + ${box.offsetXMm.toFixed(2)}mm), calc(-50% + ${box.offsetYMm.toFixed(2)}mm))`,
        }}
      />
    );
  };

  if (slot === 'principal') {
    return (
      <>
        {renderOverlayImage(
          setting.principalSignature,
          processed.principal,
          'signature',
          'Tanda Tangan Principal',
          'z-10'
        )}
        {includeStampOnPrincipal &&
          renderOverlayImage(
            setting.schoolStamp,
            processed.stamp,
            'stamp',
            'Stempel Sekolah',
            'z-20'
          )}
      </>
    );
  }

  return renderOverlayImage(
    setting.curriculumManagerSignature,
    processed.curriculumManager,
    'signature',
    'Tanda Tangan National Curriculum Manager',
    'z-10'
  );
};
