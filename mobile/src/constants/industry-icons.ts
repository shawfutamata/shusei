// Web の industryIconPaths と同じ業種グループ。Metro は mobile/ の外を読めないので写している。
import beautyHealthIcon from '@/assets/icons/industries/beauty-health.png';
import constructionRealestateIcon from '@/assets/icons/industries/construction-realestate.png';
import designPrintIcon from '@/assets/icons/industries/design-print.png';
import eventEntertainmentIcon from '@/assets/icons/industries/event-entertainment.png';
import financeInsuranceIcon from '@/assets/icons/industries/finance-insurance.png';
import foodIcon from '@/assets/icons/industries/food.png';
import hrEducationIcon from '@/assets/icons/industries/hr-education.png';
import itSystemIcon from '@/assets/icons/industries/it-system.png';
import legalConsultingIcon from '@/assets/icons/industries/legal-consulting.png';
import manufacturingWholesaleIcon from '@/assets/icons/industries/manufacturing-wholesale.png';
import medicalWelfareIcon from '@/assets/icons/industries/medical-welfare.png';
import otherIcon from '@/assets/icons/industries/other.png';
import retailEcIcon from '@/assets/icons/industries/retail-ec.png';
import transportLogisticsIcon from '@/assets/icons/industries/transport-logistics.png';
import videoPhotoIcon from '@/assets/icons/industries/video-photo.png';
import webAdIcon from '@/assets/icons/industries/web-ad.png';

export const industryIconSources: Record<string, number> = {
  'IT・システム': itSystemIcon, 'Web・広告': webAdIcon,
  '映像・写真': videoPhotoIcon, 'デザイン・印刷': designPrintIcon,
  '建設・不動産': constructionRealestateIcon, '製造・卸売': manufacturingWholesaleIcon,
  '小売・EC': retailEcIcon, '飲食・食品': foodIcon,
  '美容・健康': beautyHealthIcon, '医療・福祉': medicalWelfareIcon,
  '士業・コンサル': legalConsultingIcon, '人材・教育': hrEducationIcon,
  '金融・保険': financeInsuranceIcon, '運輸・物流': transportLogisticsIcon,
  'イベント・エンタメ': eventEntertainmentIcon, 'その他': otherIcon,
};

export function getIndustryIconSource(group: string) {
  return industryIconSources[group] ?? industryIconSources['その他'];
}
