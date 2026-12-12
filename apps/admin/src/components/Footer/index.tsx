import { GithubOutlined } from '@ant-design/icons';
import packageJson from '@root/package.json';
import { useIntl } from '@umijs/max';
import { Divider } from 'antd';
import { createStyles } from 'antd-style';
import React from 'react';

const DEFAULT_REPO_URL = 'https://github.com/Gan-Xing/OpenCore';

const getRepoUrl = () => {
  if (!packageJson.repository) return DEFAULT_REPO_URL;
  const repo =
    typeof packageJson.repository === 'string'
      ? packageJson.repository
      : (packageJson.repository as { url: string }).url;
  const match = repo.match(/github\.com[:/]([^/]+)\/([^/.]+)/);
  if (!match) return DEFAULT_REPO_URL;
  return `https://github.com/${match[1]}/${match[2]}`;
};

const REPO_URL = getRepoUrl();
const COMMIT_HASH = process.env.COMMIT_HASH || '';

const useStyles = createStyles(({ token, css }) => ({
  footer: css`
    padding: 16px 24px;
    text-align: center;
    color: ${token.colorTextDescription};
    font-size: ${token.fontSizeSM}px;
    line-height: ${token.lineHeight};
    background: transparent;
  `,
  copyright: css`
    margin-bottom: 6px;
  `,
  link: css`
    color: ${token.colorTextDescription};
    text-decoration: none;
    transition: color ${token.motionDurationMid};

    &:hover {
      color: ${token.colorText};
    }
  `,
  meta: css`
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 6px 12px;
    font-family: ${token.fontFamilyCode};
    font-size: ${token.fontSizeSM - 1}px;
  `,
  group: css`
    display: inline-flex;
    align-items: center;
    gap: 4px;
  `,
  label: css`
    color: ${token.colorTextQuaternary};
  `,
  divider: css`
    display: inline-block;
    vertical-align: middle;
  `,
}));

const Footer: React.FC<{ productName?: string | false }> = ({
  productName,
}) => {
  const { styles } = useStyles();
  const intl = useIntl();
  const year = new Date().getFullYear();
  const title =
    productName ||
    intl.formatMessage({
      id: 'app.footer.product',
      defaultMessage: 'OpenCore Admin',
    });

  if (process.env.NODE_ENV !== 'development') {
    return (
      <div className={styles.footer}>
        {title} &copy; {year}
      </div>
    );
  }

  return (
    <div className={styles.footer}>
      <div className={styles.copyright}>
        {title} &copy; {year}
      </div>
      <div className={styles.meta}>
        <span className={styles.group}>
          <span className={styles.label}>
            {intl.formatMessage({
              id: 'app.footer.version',
              defaultMessage: 'Version',
            })}
          </span>
          <a
            className={styles.link}
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            {__APP_VERSION__}
          </a>
          {COMMIT_HASH && (
            <a
              className={styles.link}
              href={`${REPO_URL}/commit/${COMMIT_HASH}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {COMMIT_HASH.slice(0, 7)}
            </a>
          )}
        </span>
        <Divider orientation="vertical" className={styles.divider} />
        <span className={styles.group}>
          <span className={styles.label}>Umi</span>
          <a
            className={styles.link}
            href="https://umijs.org/"
            target="_blank"
            rel="noopener noreferrer"
          >
            {__UMI_VERSION__}
          </a>
        </span>
        <Divider orientation="vertical" className={styles.divider} />
        <span className={styles.group}>
          <span className={styles.label}>
            {intl.formatMessage({
              id: 'app.footer.bundler',
              defaultMessage: 'Bundler',
            })}
          </span>
          <span className={styles.link}>
            {__BUILD_BUNDLER__} {__BUILD_BUNDLER_VERSION__}
          </span>
        </span>
        <Divider orientation="vertical" className={styles.divider} />
        <a
          className={styles.link}
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          <GithubOutlined style={{ marginRight: 4 }} />
          {intl.formatMessage({
            id: 'app.footer.repository',
            defaultMessage: 'Repository',
          })}
        </a>
      </div>
    </div>
  );
};

export default Footer;
