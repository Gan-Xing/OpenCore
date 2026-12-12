import { UploadOutlined } from '@ant-design/icons';
import { useIntl } from '@umijs/max';
import { Button, Space, Typography, Upload, message } from 'antd';
import { useRef } from 'react';

const defaultLogo = '/logo.svg';

// Re-encode a small, self-contained PNG so login works before file authentication.
export async function prepareBrandLogo(file: File): Promise<string> {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 2 * 1024 * 1024
  ) {
    throw new Error('Invalid image type or size');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image processing unavailable');
    for (const size of [128, 96, 64]) {
      const scale = Math.min(size / bitmap.width, size / bitmap.height, 1);
      canvas.width = Math.max(Math.round(bitmap.width * scale), 1);
      canvas.height = Math.max(Math.round(bitmap.height * scale), 1);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const image = canvas.toDataURL('image/png');
      if (image.startsWith('data:image/png;base64,') && image.length <= 30000) {
        return image;
      }
    }
    throw new Error('Image exceeds logo size limit');
  } finally {
    bitmap.close();
  }
}

export function BrandLogoPicker({
  value,
  onChange,
  onLoading,
}: {
  value?: string;
  onChange?: (value: string) => void;
  onLoading: (busy: boolean) => void;
}) {
  const intl = useIntl();
  const request = useRef(0);
  const upload = async (file: File) => {
    const current = ++request.current;
    onLoading(true);
    try {
      const image = await prepareBrandLogo(file);
      if (current === request.current) onChange?.(image);
    } catch {
      message.error(
        intl.formatMessage({ id: 'pages.system.config.brand.invalid' }),
      );
    } finally {
      if (current === request.current) onLoading(false);
    }
    return Upload.LIST_IGNORE;
  };

  return (
    <Space direction="vertical">
      <Space wrap>
        <img
          id="brand-logo-preview"
          src={
            value?.startsWith('data:image/png;base64,') ? value : defaultLogo
          }
          alt={intl.formatMessage({ id: 'pages.system.config.brand.logo' })}
          width={52}
          height={52}
          style={{ objectFit: 'contain' }}
        />
        <Upload
          accept="image/png,image/jpeg,image/webp"
          beforeUpload={upload}
          showUploadList={false}
        >
          <Button icon={<UploadOutlined />}>
            {intl.formatMessage({ id: 'pages.system.config.brand.upload' })}
          </Button>
        </Upload>
        <Button
          type="link"
          onClick={() => {
            request.current++;
            onLoading(false);
            onChange?.(defaultLogo);
          }}
        >
          {intl.formatMessage({ id: 'pages.system.config.brand.reset' })}
        </Button>
      </Space>
      <Typography.Text type="secondary">
        {intl.formatMessage({ id: 'pages.system.config.brand.fileHint' })}
      </Typography.Text>
    </Space>
  );
}
