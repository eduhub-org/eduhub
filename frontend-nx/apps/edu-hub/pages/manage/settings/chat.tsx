import AnnouncementSettingsSection from '../../../components/pages/ManageAppSettingsContent/AnnouncementSettingsSection';
import ChatSettingsSection from '../../../components/pages/ManageAppSettingsContent/ChatSettingsSection';
import SettingsSectionPage from '../../../components/pages/ManageSettings/SettingsSectionPage';

export default function ChatSettingsPage() {
  return (
    <SettingsSectionPage itemId="chat">
      <ChatSettingsSection />
      <AnnouncementSettingsSection />
    </SettingsSectionPage>
  );
}
