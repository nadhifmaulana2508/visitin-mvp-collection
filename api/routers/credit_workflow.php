<?php

$creditWorkflow = null;

switch ($action) {
    case 'credit_workflow_bootstrap':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->bootstrap();
        break;
    case 'credit_workflow_products':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->products();
        break;
    case 'credit_workflow_product_save':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->saveProduct(readJsonBody());
        break;
    case 'credit_workflow_product_requirements':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->productRequirements($_GET);
        break;
    case 'credit_workflow_product_requirement_save':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->saveProductRequirement(readJsonBody());
        break;
    case 'credit_workflow_create':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->create(readJsonBody());
        break;
    case 'credit_workflow_list':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->list($_GET);
        break;
    case 'credit_workflow_agenda':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->agenda();
        break;
    case 'credit_workflow_detail':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        $token = AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->detail($_GET, $token);
        break;
    case 'credit_workflow_realization_account_save':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        $token = AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->saveRealizationAccount(readJsonBody(), $token);
        break;
    case 'credit_workflow_realization_mode':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->realizationModeSettings();
        break;
    case 'credit_workflow_realization_mode_save':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->saveRealizationMode(readJsonBody());
        break;
    case 'credit_workflow_pipeline_recommendations':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        $token = AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->pipelineRecommendations($_GET, $token);
        break;
    case 'credit_workflow_assign':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->assign(readJsonBody());
        break;
    case 'credit_workflow_follow_up':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->followUp(readJsonBody());
        break;
    case 'credit_workflow_survey_complete':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->completeSurvey(readJsonBody());
        break;
    case 'credit_workflow_pipeline_decision':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->savePipelineDecision(readJsonBody());
        break;
    case 'credit_workflow_collection_start':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->startCollection(readJsonBody());
        break;
    case 'credit_workflow_collection_item':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->updateCollectionItem(readJsonBody());
        break;
    case 'credit_workflow_collection_submit':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->submitCollection(readJsonBody());
        break;
    case 'credit_workflow_collection_approve':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->approveCollection(readJsonBody());
        break;
    case 'credit_workflow_collection_file':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->collectionFile($_GET);
        break;
    case 'credit_workflow_followup_photo':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->followUpPhoto($_GET);
        break;
    case 'credit_workflow_rac':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->saveRac(readJsonBody());
        break;
    case 'credit_workflow_finalize':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->finalize(readJsonBody());
        break;
    default:
        return false;
}

return true;
